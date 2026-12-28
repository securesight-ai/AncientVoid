/**
 * EPIC-P110 (ADR-0117, ADR-0173 §4): Platten und Swap der Hosts mit eigenem Hub für die Netz-Seite.
 * Der Reader von hostmetrics holt sie bei den Peers (`/api/hostmetrics?scope=local`, gibt es seit EPIC-P81 —
 * auch ältere Peers liefern das). Die Netz-Seite liest synchron; deshalb hält dieser Baustein den letzten
 * Stand je Peer und frischt ihn beim Lesen der Netz-Berichte auf, höchstens einmal je Frist.
 */
import type { HostMetricRange, HostMetricsDetail, HostMetricsHistory, HostMetricsReport } from "@ancientvoid/contracts";
import type { HostMetricsQuelle } from "../features/netz/infrastructure/hostmetrics-messwert.ts";

type Ergebnis<T> = { ok: true; value: T } | { ok: false; error: string };

/** Der Ausschnitt des hostmetrics-Readers, den die Netz-Seite braucht. */
export interface PeerMesswertLeser {
  report(scope: undefined): Promise<HostMetricsReport>;
  detail(id: string, scope: undefined): Promise<Ergebnis<HostMetricsDetail>>;
  history(id: string, key: string, range: HostMetricRange, scope: undefined): Promise<Ergebnis<HostMetricsHistory>>;
}

/** Nur diese Reihen braucht die Netz-Seite: Belegung je Mount und Swap. */
const NETZ_REIHE = (key: string) => (key.startsWith("fs:") && key.endsWith(":used_percent")) || key === "memory:swap_used" || key === "memory:swap_total";

interface PeerStand {
  host: { id: string; label: string; status: { ok: true } | { ok: false; error: string } };
  sample: NonNullable<ReturnType<HostMetricsQuelle["detail"]>>["sample"];
  woche: Map<string, HostMetricsHistory>;
}

export function peerMesswertQuelle(
  lokal: HostMetricsQuelle | null,
  leser: PeerMesswertLeser,
  deps: { intervalSec: number; now?: () => number },
): HostMetricsQuelle & { abrufen(): Promise<void> } {
  const now = deps.now ?? Date.now;
  const stand = new Map<string, PeerStand>();
  let abgerufenUm = Number.NEGATIVE_INFINITY;
  let laufend: Promise<void> | null = null;
  const lokaleIds = () => new Set((lokal?.hosts() ?? []).map((h) => h.id));

  async function peerLesen(host: PeerStand["host"]): Promise<void> {
    const alt = stand.get(host.id);
    if (!host.status.ok) {
      // Ein Peer, der gerade nicht antwortet, behält seine letzten Werte; sein Fehler steht daneben.
      stand.set(host.id, { host, sample: alt?.sample ?? null, woche: alt?.woche ?? new Map() });
      return;
    }
    const detail = await leser.detail(host.id, undefined);
    if (!detail.ok) {
      stand.set(host.id, { host: { ...host, status: { ok: false, error: detail.error } }, sample: alt?.sample ?? null, woche: alt?.woche ?? new Map() });
      return;
    }
    const sample = detail.value.sample;
    const woche = new Map<string, HostMetricsHistory>();
    const keys = (sample?.points ?? []).map((p) => p.key).filter(NETZ_REIHE);
    await Promise.all(
      keys.map(async (key) => {
        const verlauf = await leser.history(host.id, key, "7d", undefined);
        if (verlauf.ok) woche.set(key, verlauf.value);
        else if (alt?.woche.has(key)) woche.set(key, alt.woche.get(key)!);
      }),
    );
    stand.set(host.id, { host, sample: sample ? { ts: sample.ts, points: sample.points } : null, woche });
  }

  async function lesen(): Promise<void> {
    try {
      const report = await leser.report(undefined);
      const eigene = lokaleIds();
      const peers = report.hosts.filter((h) => h.kind === "peer" && !eigene.has(h.id));
      await Promise.all(peers.map((h) => peerLesen({ id: h.id, label: h.label, status: h.status }).catch(() => undefined)));
    } catch {
      // Der Reader wirft nicht für einzelne Peers; scheitert er ganz, bleibt der letzte Stand.
    } finally {
      abgerufenUm = now();
    }
  }

  return {
    abrufen() {
      if (laufend) return laufend;
      if (now() - abgerufenUm < deps.intervalSec * 1000) return Promise.resolve();
      laufend = lesen().finally(() => (laufend = null));
      return laufend;
    },
    hosts() {
      const eigene = lokal?.hosts() ?? [];
      const ids = new Set(eigene.map((h) => h.id));
      return [...eigene, ...[...stand.values()].filter((s) => !ids.has(s.host.id)).map((s) => s.host)];
    },
    detail(id) {
      if (lokaleIds().has(id)) return lokal!.detail(id);
      const peer = stand.get(id);
      return peer ? { sample: peer.sample } : null;
    },
    history(id, key, range) {
      if (lokaleIds().has(id)) return lokal!.history(id, key, range);
      // Das 90-Tage-Fenster holt sich die Netz-Seite nur für lange Trends; für Peers gibt es vorerst die Woche.
      return range === "7d" ? (stand.get(id)?.woche.get(key) ?? null) : null;
    },
  };
}
