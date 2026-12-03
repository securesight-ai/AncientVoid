/**
 * EPIC-P101 T101.27 — Feature system (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerSystemRoutes } from "./presentation/system.routes.ts";

export interface SystemDeps {
  readonly featureName: "system";
}

export interface SystemFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createSystemFeature(deps: SystemDeps): SystemFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerSystemRoutes(app, ctx as never);
    },
  };
}
