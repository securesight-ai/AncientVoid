import { ExternalReadings, type HostMetricPoint } from "@ancientvoid/contracts";
import type { HostCollector } from "./collector.ts";
import { point } from "./types.ts";

export interface ExternalSourceDeps {
  id: string;
  intervalSec: number;
  /** stdout des konfigurierten Programms; wirft bei Fehler oder Zeitüberschreitung. */
  run(): Promise<string>;
  nowMs(): number;
}

function parse(id: string, stdout: string): HostMetricPoint[] {
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new Error("Ausgabe ist kein JSON");
  }
  const readings = ExternalReadings.safeParse(json);
  if (!readings.success) throw new Error("Ausgabe passt nicht zu ancientvoid.messwerte/1");
  return readings.data.points.map(({ key, reason, ...p }) =>
    point({ ...p, key: `ext:${id}:${key}`, group: "power", source: id, ...(reason ? { reason } : {}) }),
  );
}

/**
 * ADR-0186: externe Quelle neben den eingebauten Sammlern. Sie hält den Sammeltakt nie auf: der
 * Aufruf läuft im Hintergrund, `read` gibt den letzten Stand. Werte, die älter als drei Abstände
 * sind, entfallen; ein Fehler bleibt sichtbar, bis ein Lauf wieder gelingt.
 */
export function createExternalSource(deps: ExternalSourceDeps): { name: string; read(): Promise<HostMetricPoint[]> } {
  let startedAt = Number.NEGATIVE_INFINITY;
  let running = false;
  let last: { at: number; points: HostMetricPoint[] } | null = null;
  let failure: Error | null = null;

  async function refresh(): Promise<void> {
    running = true;
    try {
      last = { at: deps.nowMs(), points: parse(deps.id, await deps.run()) };
      failure = null;
    } catch (err) {
      last = null;
      failure = err instanceof Error ? err : new Error(String(err));
    } finally {
      running = false;
    }
  }

  return {
    name: deps.id,
    async read() {
      const now = deps.nowMs();
      if (!running && now - startedAt >= deps.intervalSec * 1000) {
        startedAt = now;
        void refresh();
      }
      if (failure) throw failure;
      return last && now - last.at <= deps.intervalSec * 3000 ? last.points : [];
    },
  };
}

/**
 * Externe Quelle als eigener Host (`host` am Konfigurationseintrag): der Takt liefert nur ihre Punkte.
 * Ein Fehler landet wie bei jedem Sammler im Muster, die übrigen Hosts bleiben unberührt.
 */
export function createExternalHostCollector(external: { name: string; read(): Promise<HostMetricPoint[]> }, nowMs: () => number): HostCollector {
  return {
    async collect() {
      const ts = new Date(nowMs()).toISOString();
      try {
        return { ts, points: await external.read(), errors: [] };
      } catch (err) {
        const error = (err instanceof Error ? err.message : String(err)).slice(0, 200);
        return { ts, points: [], errors: [{ source: external.name, error }] };
      }
    },
  };
}
