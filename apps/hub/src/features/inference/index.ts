/**
 * EPIC-P106 T106.51 — Feature `inference` (ADR-0146): Token-Tempo, Pfortenlage und die manuelle
 * Modell-Anbindung. Früher `packages/core/src/modules/inference`; die Exporte dort sind weg.
 * Nach außen geht die Fabrik und die Typen; Tracker und Pforte baut `composition/inference.ts`.
 * EPIC-P112 T112.58: Deps-Felder in der Fabrik gelesen (N10/D4b).
 */
import type { FastifyInstance } from "fastify";
import type { InferenceGateView, InferenceKeyReader, InferenceSettings, InferenceSources } from "./application/ports.ts";
import { registerInferenceRoutes } from "./presentation/inference.routes.ts";

export type { Pforte } from "./application/pforte.ts";
export type { InferenceTracker } from "./application/tracker.ts";
export type { InferenceGateView, InferenceSettings, InferenceSources } from "./application/ports.ts";

/** D4: genau ein Parameter. Ohne `settings` bleiben nur Quellen und Momentaufnahme. */
export interface InferenceDeps {
  tracker: InferenceSources | null;
  settings: InferenceSettings | null;
  pforte: InferenceGateView | null;
  fetch: typeof fetch;
  readKey: InferenceKeyReader;
}

export interface InferenceFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createInferenceFeature(deps: InferenceDeps): InferenceFeature {
  const tracker = deps.tracker;
  const settings = deps.settings;
  const pforte = deps.pforte;
  const fetchImpl = deps.fetch;
  const readKey = deps.readKey;
  return {
    registerRoutes(app) {
      registerInferenceRoutes(app, { tracker, settings, pforte, fetch: fetchImpl, readKey });
    },
  };
}
