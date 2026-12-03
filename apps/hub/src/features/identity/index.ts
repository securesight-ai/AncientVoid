/**
 * EPIC-P101 T101.27 — Feature identity (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerIdentityRoutes } from "./presentation/identity.routes.ts";

export interface IdentityDeps {
  readonly featureName: "identity";
}

export interface IdentityFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createIdentityFeature(deps: IdentityDeps): IdentityFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerIdentityRoutes(app, ctx as never);
    },
  };
}
