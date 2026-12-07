import type { Gatekeeper } from "./service.ts";
import type { GatekeeperModelConfig } from "./model.ts";


/**
 * EPIC-P106 T106.74: öffentliche Typen des Gatekeeper-Features (D2: Verbraucher
 * holen Typen aus `application/api.ts`). Der Modellschlüssel ist hier schon
 * gelesen — Datei-I/O ist Sache der Composition, nicht des Features.
 * `model: null` heißt bewusst „nur Regelkarte“, nicht „aus“.
 */
export interface GatekeeperFeatureConfig {
  enabled: boolean;
  model: GatekeeperModelConfig | null;
  timeoutMs?: number | undefined;
  minConfidence?: number | undefined;
}

export interface GatekeeperFeature {
  /** null, wenn der Gatekeeper ausgeschaltet ist — Sessions laufen ohne ihn. */
  gatekeeper: Gatekeeper | null;
}
