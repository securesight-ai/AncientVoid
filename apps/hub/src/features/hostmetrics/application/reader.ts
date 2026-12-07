import { HostMetricsDetail, HostMetricsHistory, HostMetricsReport, type HostMetricRange, type HostMetricsHost } from "@ancientvoid/contracts";
import type { HostMetricsPeer, HostMetricsPeers, PeerFetcher } from "./ports.ts";
import type { HostMetricsService } from "./service.ts";

/**
 * EPIC-P81 (ADR-0117): jeder Hub misst und speichert sich selbst; der Home-Hub
 * führt beim Lesen zusammen. `scope=local` verhindert, dass Peers sich im Kreis fragen.
 */
type HostMetricsScope = "local" | undefined;
export type PeerResult<T> = { ok: true; value: T } | { ok: false; code: 404 | 502; error: string };

export interface HostMetricsReaderDeps {
  service: HostMetricsService | null;
  peers: HostMetricsPeers;
  /** false: keine Peer-Hosts mischen. */
  mergePeers: boolean;
  fetchPeer: PeerFetcher;
  now(): Date;
}

export interface HostMetricsReader {
  report(scope: HostMetricsScope): Promise<HostMetricsReport>;
  detail(id: string, scope: HostMetricsScope): Promise<PeerResult<HostMetricsDetail>>;
  history(id: string, key: string, range: HostMetricRange, scope: HostMetricsScope): Promise<PeerResult<HostMetricsHistory>>;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 200);

export function createHostMetricsReader(deps: HostMetricsReaderDeps): HostMetricsReader {
  const lastKnown = new Map<string, HostMetricsHost[]>();
  const peers = (scope: HostMetricsScope): HostMetricsPeer[] => (scope === "local" || !deps.mergePeers ? [] : [...deps.peers.peers()]);

  async function peerHosts(peer: HostMetricsPeer): Promise<HostMetricsHost[]> {
    try {
      const report = await deps.fetchPeer(peer, "/api/hostmetrics?scope=local", HostMetricsReport);
      // Nur der eigene Host des Peers: eine ID gehört dem Hub, mit dem gekoppelt wurde.
      const hosts = report.hosts.filter((h) => h.kind === "hub").slice(0, 1).map((h) => ({ ...h, id: peer.hostId, kind: "peer" as const }));
      if (hosts.length === 0) throw new Error("Peer misst seinen Host nicht");
      lastKnown.set(peer.hostId, hosts);
      return hosts;
    } catch (err) {
      const status = { ok: false as const, error: message(err) };
      const known = lastKnown.get(peer.hostId);
      if (known) return known.map((h) => ({ ...h, status }));
      return [{ id: peer.hostId, label: peer.hostId, kind: "peer", status, ts: null, intervalSec: 0, summary: null, spark: [], today: null }];
    }
  }

  /** Eigene ID des Peers: er kennt sich unter seinem Namen, nicht unter unserem. */
  async function peerSelf(peer: HostMetricsPeer): Promise<string> {
    const report = await deps.fetchPeer(peer, "/api/hostmetrics?scope=local", HostMetricsReport);
    const self = report.hosts.find((h) => h.kind === "hub");
    if (!self) throw new Error("Peer misst seinen Host nicht");
    return self.id;
  }

  return {
    async report(scope) {
      const remote = await Promise.all(peers(scope).map(peerHosts));
      return { generatedAt: deps.now().toISOString(), hosts: [...(deps.service?.hosts() ?? []), ...remote.flat()].slice(0, 64) };
    },
    async detail(id, scope) {
      const local = deps.service?.detail(id);
      if (local) return { ok: true, value: local };
      const peer = peers(scope).find((p) => p.hostId === id);
      if (!peer) return { ok: false, code: 404, error: "unknown host" };
      try {
        const self = await peerSelf(peer);
        const detail = await deps.fetchPeer(peer, `/api/hostmetrics/host?scope=local&id=${encodeURIComponent(self)}`, HostMetricsDetail);
        return { ok: true, value: { ...detail, host: { ...detail.host, id: peer.hostId, kind: "peer" } } };
      } catch (err) {
        return { ok: false, code: 502, error: message(err) };
      }
    },
    async history(id, key, range, scope) {
      const local = deps.service?.history(id, key, range);
      if (local) return { ok: true, value: local };
      const peer = peers(scope).find((p) => p.hostId === id);
      if (!peer) return { ok: false, code: 404, error: "unknown host" };
      try {
        const self = await peerSelf(peer);
        const value = await deps.fetchPeer(peer, `/api/hostmetrics/history?scope=local&id=${encodeURIComponent(self)}&range=${range}&key=${encodeURIComponent(key)}`, HostMetricsHistory);
        return { ok: true, value };
      } catch (err) {
        return { ok: false, code: 502, error: message(err) };
      }
    },
  };
}
