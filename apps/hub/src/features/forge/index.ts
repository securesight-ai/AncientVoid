/**
 * EPIC-P101 T101.27 — Feature forge (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerForgeRoutes } from "./presentation/forge.routes.ts";

export interface ForgeDeps {
  readonly featureName: "forge";
}

export interface ForgeFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createForgeFeature(deps: ForgeDeps): ForgeFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerForgeRoutes(app, ctx as never);
    },
  };
}
