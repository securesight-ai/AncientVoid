/**
 * EPIC-P106 T106.11 — Release-Notes-Feature (ADR-0093, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Die Routen bekommen API und Ziele aus der Fabrik, nichts aus dem Service-Locator.
 */
import type { FastifyInstance } from "fastify";
import type { ReleaseNotesApi } from "./application/api.ts";
import type { ReleaseNotesTargets } from "./application/ports.ts";
import { registerReleaseNotesRoutes } from "./presentation/release-notes.routes.ts";

export interface ReleaseNotesDeps {
  /** Git-Leser (infrastructure), gebunden in der Composition. */
  reader: ReleaseNotesApi;
  targets: ReleaseNotesTargets;
}

export interface ReleaseNotesFeature {
  api: ReleaseNotesApi;
  registerRoutes(app: FastifyInstance): void;
}

/** D4: genau ein Parameter. */
export function createReleaseNotesFeature(deps: ReleaseNotesDeps): ReleaseNotesFeature {
  return {
    api: deps.reader,
    registerRoutes(app) {
      registerReleaseNotesRoutes(app, deps.reader, deps.targets);
    },
  };
}
