/** EPIC-P106 T106.74: öffentliche Tür des Gatekeeper-Features — nur für Hub-Komposition und Routen. */
import { Gatekeeper, type GatekeeperOptions } from "./application/service.ts";
import type { GatekeeperFeature } from "./application/api.ts";
import type { ModellPforte } from "./application/ports.ts";
import type { GatekeeperFeatureConfig } from "./application/api.ts";

export type { GatekeeperFeature } from "./application/api.ts";
export type { ModellPforte } from "./application/ports.ts";
export { Gatekeeper } from "./application/service.ts";
export { assessByRules, withoutFileHeredocs } from "./application/rules.ts";
export { askGatekeeperModel, valueConfidence, GATEKEEPER_GRAMMAR } from "./application/model.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface GatekeeperFeaturePorts {
  config: GatekeeperFeatureConfig;
  /** Modell-Pforte des Hubs; null = ungeöffnet (Labeln läuft direkt). */
  pforte: ModellPforte | null;
}

/** Bindet Modell und Pforte an den Gatekeeper; null heißt „aus". */
export function createGatekeeperFeature(ports: GatekeeperFeaturePorts): GatekeeperFeature {
  const { config, pforte } = ports;
  if (!config.enabled) return { gatekeeper: null };
  const model = config.model ? { ...config.model, ...(pforte ? { pforte } : {}) } : undefined;
  const opts: GatekeeperOptions = {
    ...(model ? { model } : {}),
    ...(config.timeoutMs !== undefined ? { timeoutMs: config.timeoutMs } : {}),
    ...(config.minConfidence !== undefined ? { minConfidence: config.minConfidence } : {}),
  };
  return { gatekeeper: new Gatekeeper(opts) };
}
