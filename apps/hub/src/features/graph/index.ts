/**
 * EPIC-P101 T101.27 — Feature graph (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerGraphRoutes } from "./presentation/graph.routes.ts";

export interface GraphDeps {
  readonly featureName: "graph";
}

export interface GraphFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createGraphFeature(deps: GraphDeps): GraphFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerGraphRoutes(app, ctx as never);
    },
  };
}
