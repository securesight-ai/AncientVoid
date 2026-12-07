import type { AiMetricsReport, AiMetricsSourceReport } from "@ancientvoid/contracts";
import type { AiMetricsPeers, PeerReportFetcher } from "./ports.ts";
import type { AiMetricsSampler } from "./sampler.ts";

/**
 * EPIC-P59 (ADR-0078): der Report der Metrik-Seite. Ohne Sampler eine leere
 * Quelle-Liste statt stiller Nullen; mit `mergePeers` kommen die Reports der
 * Peers dazu, ein ausgefallener Peer als eigene Quelle mit Fehler (fail loud).
 */
export interface AiMetricsReporterDeps {
  sampler: AiMetricsSampler | null;
  mergePeers: boolean;
  peers: AiMetricsPeers;
  fetchPeerReport: PeerReportFetcher;
  selfLabel: string;
  now(): Date;
}

function prefixSources(hostId: string, sources: AiMetricsSourceReport[]): AiMetricsSourceReport[] {
  return sources.map((s) => ({
    ...s,
    id: `${hostId}:${s.id}`,
    label: s.label.startsWith(`${hostId} `) || s.label.startsWith(`${hostId}·`) ? s.label : `${hostId} · ${s.label}`,
  }));
}

export async function aiMetricsReport(deps: AiMetricsReporterDeps): Promise<AiMetricsReport> {
  const local: AiMetricsReport = deps.sampler
    ? deps.sampler.report()
    : {
        generatedAt: deps.now().toISOString(),
        intervalSec: 10,
        windowSec: 900,
        self: { hostLabel: deps.selfLabel },
        sources: [],
      };

  if (!deps.mergePeers) return local;
  const peers = deps.peers.peers();
  if (peers.length === 0) return local;

  const peerParts = await Promise.all(
    peers.map(async (peer) => {
      const result = await deps.fetchPeerReport(peer.url, peer.token);
      if ("error" in result) {
        const failed: AiMetricsSourceReport = {
          id: `${peer.hostId}:peer`,
          kind: "hub-host",
          label: `${peer.hostId} · Peer`,
          url: peer.url,
          status: { ok: false, error: result.error },
          lastSampleAt: null,
          fields: [],
        };
        return [failed];
      }
      return prefixSources(peer.hostId, result.sources);
    }),
  );

  return {
    ...local,
    generatedAt: deps.now().toISOString(),
    sources: [...local.sources, ...peerParts.flat()],
  };
}
