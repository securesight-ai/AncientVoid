import type { HostMetricPoint, HostMetricRange, HostMetricsHistory } from "@ancientvoid/contracts";
import type { NetzFenster, NetzMesswertPort } from "../application/ports.ts";
import type { Punkt } from "../domain/reihe.ts";

const MOUNT_PRÄFIX = "fs:";
const BELEGUNG = ":used_percent";
const SWAP_BELEGT = "memory:swap_used";
const SWAP_GESAMT = "memory:swap_total";

/** Fehlende Quellen dieses Adapters: kein Messdienst; oder nur der Dienst, der keine Peers zusammenführt. */
const KEIN_MESSDIENST = "messwerte";
const KEINE_PEERS = "peers";

/**
 * Der Ausschnitt der hostmetrics-Anwendungs-API, den dieser Adapter liest — strukturell, damit das
 * Feature das andere nicht importiert (ADR-0146); die Composition steckt den Dienst dahinter.
 */
export interface HostMetricsQuelle {
  hosts(): readonly { id: string; label: string; status: { ok: true } | { ok: false; error: string } }[];
  detail(id: string): { sample: { ts: string; points: readonly HostMetricPoint[] } | null } | null;
  history(id: string, key: string, range: HostMetricRange): HostMetricsHistory | null;
}

/**
 * EPIC-P110 T110.7 (ADR-0117, ADR-0154): Ist-Seite über die Punkte von hostmetrics — Belegung aus
 * `fs:<mount>:used_percent` (T110.1), Swap aus `memory:swap_used` und `memory:swap_total`.
 * Was der Adapter nicht lesen kann, sagt er in `fehlendeQuellen`. Jede Verlaufs-Abfrage kostet,
 * deshalb liest er das 90-Tage-Fenster nur auf Verlangen, dann nur, was vor der Woche liegt,
 * und je Fensterrand einmal.
 */
export function hostmetricsMesswertPort(quelle: HostMetricsQuelle | null, opts: { mitPeers?: boolean } = {}): NetzMesswertPort {
  if (!quelle) return { fehlendeQuellen: [KEIN_MESSDIENST], hosts: () => [], belegung: () => [], swap: () => [] };

  const wert = (points: readonly HostMetricPoint[], key: string): number | null => points.find((p) => p.key === key)?.value ?? null;
  const prozent = (teil: number | null, ganz: number | null): number | null => (teil !== null && ganz !== null && ganz > 0 ? (teil / ganz) * 100 : null);
  const reihe = (history: HostMetricsHistory | null): Punkt[] => (history?.points ?? []).map(([ts, mittel]) => ({ ts, value: mittel }));
  /** Das 90-Tage-Fenster je Schlüssel hängt nur von `vor` ab und ist abgeschlossen — je Fensterrand einmal lesen. */
  const ältere = new Map<string, { vor: number; reihe: readonly Punkt[] }>();
  const verlauf = (host: string, key: string, fenster: NetzFenster): readonly Punkt[] => {
    if (fenster === "woche") return reihe(quelle.history(host, key, "7d"));
    const id = `${host} ${key}`;
    const bekannt = ältere.get(id);
    if (bekannt && bekannt.vor === fenster.vor) return bekannt.reihe;
    const grob = quelle.history(host, key, "90d");
    const schrittMs = (grob?.stepSec ?? 0) * 1000;
    const gefiltert = reihe(grob).filter((p) => p.ts + schrittMs <= fenster.vor);
    ältere.set(id, { vor: fenster.vor, reihe: gefiltert });
    return gefiltert;
  };

  return {
    // Der Messdienst kennt eigene und SSH-Hosts; die Peers kommen nur, wenn die Composition sie dazulegt.
    fehlendeQuellen: opts.mitPeers ? [] : [KEINE_PEERS],
    hosts() {
      return quelle.hosts().map((host) => {
        const sample = quelle.detail(host.id)?.sample ?? null;
        const points = sample?.points ?? [];
        return {
          host: host.id,
          label: host.label,
          error: host.status.ok ? null : host.status.error,
          ts: sample ? Date.parse(sample.ts) : null,
          disks: points.flatMap((p) => {
            if (!p.key.startsWith(MOUNT_PRÄFIX) || !p.key.endsWith(BELEGUNG) || p.value === null) return [];
            return [{ mount: p.key.slice(MOUNT_PRÄFIX.length, -BELEGUNG.length), usedPercent: p.value }];
          }),
          swapUsedPercent: prozent(wert(points, SWAP_BELEGT), wert(points, SWAP_GESAMT)),
        };
      });
    },
    belegung: (host, mount, fenster) => verlauf(host, `${MOUNT_PRÄFIX}${mount}${BELEGUNG}`, fenster),
    swap(host, fenster) {
      const ganz = new Map(verlauf(host, SWAP_GESAMT, fenster).map((p) => [p.ts, p.value]));
      return verlauf(host, SWAP_BELEGT, fenster).flatMap((p) => {
        const value = prozent(p.value, ganz.get(p.ts) ?? null);
        return value === null ? [] : [{ ts: p.ts, value }];
      });
    },
  };
}
