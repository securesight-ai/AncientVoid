/**
 * EPIC-P101 T101.27 — Feature factory (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerFactoryRoutes } from "./presentation/factory.routes.ts";

export interface FactoryDeps {
  readonly featureName: "factory";
}

export interface FactoryFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createFactoryFeature(deps: FactoryDeps): FactoryFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerFactoryRoutes(app, ctx as never);
    },
  };
}
