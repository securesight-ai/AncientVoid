import type { HostMetricPoint, HostMetricRange, HostMetricsHistory } from "@ancientvoid/contracts";
import type { NetzMesswertPort } from "../application/ports.ts";
import type { Punkt } from "../domain/reihe.ts";

const MOUNT_PRÄFIX = "fs:";
const BELEGUNG = ":used_percent";
const SWAP_BELEGT = "memory:swap_used";
const SWAP_GESAMT = "memory:swap_total";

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
 * Ohne Messdienst bleibt alles leer.
 */
export function hostmetricsMesswertPort(quelle: HostMetricsQuelle | null): NetzMesswertPort {
  const wert = (points: readonly HostMetricPoint[], key: string): number | null => points.find((p) => p.key === key)?.value ?? null;
  const prozent = (teil: number | null, ganz: number | null): number | null => (teil !== null && ganz !== null && ganz > 0 ? (teil / ganz) * 100 : null);
  const reihe = (history: HostMetricsHistory | null): Punkt[] => (history?.points ?? []).map(([ts, mittel]) => ({ ts, value: mittel }));

  /** Sieben Tage in Viertelstunden; reicht ein Lauf bis zum Fensterrand, entscheidet der 90-Tage-Verlauf (3-h-Schritte) über den Anfang. */
  const verlauf = (host: string, key: string): readonly Punkt[] => {
    const fein = reihe(quelle?.history(host, key, "7d") ?? null);
    const rand = fein[0]?.ts;
    if (rand === undefined) return [];
    const grob = quelle?.history(host, key, "90d") ?? null;
    const schrittMs = (grob?.stepSec ?? 0) * 1000;
    return [...reihe(grob).filter((p) => p.ts + schrittMs <= rand), ...fein];
  };

  return {
    hosts() {
      return quelle?.hosts().map((host) => {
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
      }) ?? [];
    },
    belegung: (host, mount) => verlauf(host, `${MOUNT_PRÄFIX}${mount}${BELEGUNG}`),
    swap(host) {
      const ganz = new Map(verlauf(host, SWAP_GESAMT).map((p) => [p.ts, p.value]));
      return verlauf(host, SWAP_BELEGT).flatMap((p) => {
        const value = prozent(p.value, ganz.get(p.ts) ?? null);
        return value === null ? [] : [{ ts: p.ts, value }];
      });
    },
  };
}
