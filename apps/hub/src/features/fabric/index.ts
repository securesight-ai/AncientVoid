/**
 * EPIC-P106 T106.55 — Feature `fabric` (ADR-0146): Observability + Soft-Stop.
 * Früher `packages/core/src/modules/fabric`; Quelle und Barrel dort sind weg.
 * D4: genau ein Parameter, Felder Pflicht. Bindung in composition/fabric.ts.
 */
import type { FastifyInstance } from "fastify";
import type { FabricApi } from "./application/api.ts";
import { registerFabricRoutes } from "./presentation/fabric.routes.ts";

export interface FabricDeps {
  service: FabricApi | null;
}

export interface FabricFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createFabricFeature(deps: FabricDeps): FabricFeature {
  return {
    registerRoutes(app) {
      registerFabricRoutes(app, deps.service);
    },
  };
}
