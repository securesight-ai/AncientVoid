/**
 * EPIC-P101 T101.27 — Feature access (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerAccessRoutes } from "./presentation/access.routes.ts";

export interface AccessDeps {
  readonly featureName: "access";
}

export interface AccessFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createAccessFeature(deps: AccessDeps): AccessFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerAccessRoutes(app, ctx as never);
    },
  };
}
