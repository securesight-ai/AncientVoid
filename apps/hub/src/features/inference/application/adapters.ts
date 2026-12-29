import { assertPromShape, promReading } from "../domain/prom-engines.ts";
import { poolAdapter } from "./pool-adapter.ts";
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

import type { AdapterRegistry, EngineAdapter } from "./adapter-types.ts";
export type { AdapterHolen, AdapterRegistry, EngineAdapter, Quelle, QuelleTeil } from "./adapter-types.ts";

const STRATA_ACCEPT = "application/json";
const PROM_ACCEPT = "text/plain; version=0.0.4";

const strataAdapter: EngineAdapter = {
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

const halogenAdapter: EngineAdapter = promAdapter("halogen", ["/health", "/cache"], PROM_ACCEPT);
const llamacppAdapter: EngineAdapter = promAdapter("llamacpp", [], PROM_ACCEPT);

/** Die staatenlosen Adapter. `pool` (EPIC-P131) ist stateful und entsteht je Registry in `registryMit`. */
export const STANDARD_ADAPTER: AdapterRegistry = {
  strata: strataAdapter,
  halogen: halogenAdapter,
  llamacpp: llamacppAdapter,
};

/**
 * Registry um Test- oder Projekt-Adapter ergänzen; eine Art überschreibt die Standard-Registry nie still,
 * sondern bewusst. Der `pool`-Adapter hält Zustand je Quelle (Fenster-Buch, Verlauf), deshalb je Registry
 * eine frische Instanz — nie eine geteilte zwischen zwei Trackern.
 */
export function registryMit(zusatz: AdapterRegistry | undefined): AdapterRegistry {
  return { ...STANDARD_ADAPTER, pool: poolAdapter(), ...(zusatz ?? {}) };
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
