/**
 * EPIC-P106 T106.39 — Mockup-Werkstatt als Feature (ADR-0144/0145, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Die Bindung der Ablage an den Port `MockupsApi` steht in composition/mockups.ts.
 */
import type { FastifyInstance } from "fastify";
import type { MockupsRouteDeps } from "./presentation/mockups.routes.ts";
import type { MockupsApi } from "./application/api.ts";
import { registerMockupsRoutes } from "./presentation/mockups.routes.ts";

export type { MockupsApi } from "./application/api.ts";

export interface MockupsDeps {
  api: MockupsApi;
}

export interface MockupsFeature {
  /** `ctx` liefert Sessions und projectRoots, solange sessions noch nicht umgezogen ist. */
  registerRoutes(app: FastifyInstance, ctx: MockupsRouteDeps): void;
}

export function createMockupsFeature(deps: MockupsDeps): MockupsFeature {
  return {
    registerRoutes(app, ctx) {
      registerMockupsRoutes(app, ctx, deps.api);
    },
  };
}

/** EPIC-P112 T112.115: hubctl mockups prüft Inventarverlust über die Feature-Tür. */
export { inventoryLoss, inventoryOf } from "./domain/polish.ts";
