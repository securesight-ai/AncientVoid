/**
 * EPIC-P101 T101.27 — Feature fabric (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerFabricRoutes } from "./presentation/fabric.routes.ts";

export interface FabricDeps {
  readonly featureName: "fabric";
}

export interface FabricFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createFabricFeature(deps: FabricDeps): FabricFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerFabricRoutes(app, ctx as never);
    },
  };
}
