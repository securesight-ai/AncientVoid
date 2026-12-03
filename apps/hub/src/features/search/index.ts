/**
 * EPIC-P101 T101.27 — Feature search (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerSearchRoutes } from "./presentation/search.routes.ts";

export interface SearchDeps {
  readonly featureName: "search";
}

export interface SearchFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createSearchFeature(deps: SearchDeps): SearchFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerSearchRoutes(app, ctx as never);
    },
  };
}
