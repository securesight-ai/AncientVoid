import type { DeltaBook } from "../domain/prom.ts";
import type { EngineReading } from "../domain/engine.ts";
import { assertPromShape, promReading } from "../domain/prom-engines.ts";
import { assertStrataShape, strataReading } from "../domain/strata.ts";

/**
 * EPIC-P131 T131.2 (ADR-0184): die Grenze für alle Engines. **Nur ein Adapter kennt seine
 * Engine** — welchen Accept-Kopf sie braucht, welche Pfade sie neben der Metrik hat, wie
 * ihre Antwort in die Normalform (`domain/engine.ts`) kommt. Der Tracker führt aus, was
 * der Adapter erklärt, und verzweigt selbst auf keine Art.
 *
 * Eine neue Engine ist damit: ein Adapter hier (oder im Test über `opts.adapter`), ein
 * Konfigurationseintrag, ein Fixture-Test — Vertrag, Tracker und Seite bleiben, wie sie sind.
 */

/** Eine Quelle, wie der Tracker sie führt. Der Adapter darf `book` (Zählerbuch) fortschreiben. */
export interface Quelle {
  id: string;
  kind: string;
  label: string;
  url: string;
  apiKeyFile?: string;
  book: DeltaBook | null;
  reading: EngineReading | null;
  sampledAt: string | null;
  status: { ok: true } | { ok: false; error: string };
  /** Abrufe in Folge ohne Antwort des Dienstes — die Warnung kommt zum Wechsel, nicht je Abruf. */
  fehlerSeit: number;
}

/** Ein Abruf mit Schlüssel und Fist schon ausgehandelt: wirft bei Ausfall mit dem Grund. */
export type AdapterHolen = (url: string, accept: string) => Promise<string>;

export interface EngineAdapter {
  /** Die Art, unter der der Adapter in der Registry steht — gleicher Name wie `kind` der Quelle. */
  readonly art: string;
  /** Liest eine Quelle einmal und liefert die Normalform; fehlende Werte bleiben `null`. */
  lese(quelle: Quelle, hol: AdapterHolen, umgebung: { now(): Date }): Promise<EngineReading>;
}

export type AdapterRegistry = Readonly<Record<string, EngineAdapter>>;

const STRATA_ACCEPT = "application/json";
const PROM_ACCEPT = "text/plain; version=0.0.4";

export const strataAdapter: EngineAdapter = {
  art: "strata",
  // Strata liefert auf „text/plain“ seine Prometheus-Exposition statt des JSON-Snapshots
  // (im Live-Betrieb gegen die Engine beobachtet).
  async lese(q, hol, umgebung) {
    return strataReading(assertStrataShape(JSON.parse(await hol(q.url, STRATA_ACCEPT)), q.url), umgebung.now().toISOString());
  },
};

/** llama.cpp und Halogen: Prometheus-Exposition; Rate aus Deltas, dazu optionale JSON-Nebenpfade. */
function promAdapter(art: "llamacpp" | "halogen", nebenPfade: readonly string[], accept: string): EngineAdapter {
  return {
    art,
    async lese(q, hol, umgebung) {
      const promText = await hol(q.url, accept);
      // /health und /cache sind optional (ältere Halogen-Bauten) und liegen neben /metrics, nicht darunter.
      const basis = q.url.replace(/\/$/, "").replace(/\/metrics$/, "");
      const extra = async (pfad: string): Promise<unknown> => {
        try {
          return JSON.parse(await hol(`${basis}${pfad}`, accept));
        } catch {
          return null;
        }
      };
      let health: unknown = null;
      let cache: unknown = null;
      for (const pfad of nebenPfade) {
        if (pfad === "/health") health = await extra(pfad);
        else if (pfad === "/cache") cache = await extra(pfad);
      }
      const built = promReading(art, promText, { prev: q.book, nowMs: umgebung.now().getTime(), health, cache });
      // Das Zählerbuch muss überleben, sonst entstehen aus zwei Abrufen nie Raten.
      q.book = built.book;
      assertPromShape(promText, q.url);
      return built.reading;
    },
  };
}

export const halogenAdapter: EngineAdapter = promAdapter("halogen", ["/health", "/cache"], PROM_ACCEPT);
export const llamacppAdapter: EngineAdapter = promAdapter("llamacpp", [], PROM_ACCEPT);

/** Die Standard-Registry. Weitere Arten kommen als eigener Adapter dazu — nicht als Zweig im Tracker. */
export const STANDARD_ADAPTER: AdapterRegistry = {
  strata: strataAdapter,
  halogen: halogenAdapter,
  llamacpp: llamacppAdapter,
};

/** Registry um Test- oder Projekt-Adapter ergänzen; eine Art überschreibt die Standard-Registry nie still, sondern bewusst. */
export function registryMit(zusatz: AdapterRegistry | undefined): AdapterRegistry {
  return { ...STANDARD_ADAPTER, ...(zusatz ?? {}) };
}

/** Jede konfigurierte Art braucht einen Adapter — sonst Startfehler mit Satz, nie eine stille Quelle (K9). */
export function adapterPruefen(registry: AdapterRegistry, engines: readonly { id?: string; kind: string }[]): void {
  for (let i = 0; i < engines.length; i++) {
    const e = engines[i]!;
    if (registry[e.kind]) continue;
    const bekannt = Object.keys(registry).sort().join(", ");
    throw new Error(`inference: unbekannte Engine-Art „${e.kind}“ (Quelle „${e.id ?? `${e.kind}-${i + 1}`}“); bekannt: ${bekannt}`);
  }
}
