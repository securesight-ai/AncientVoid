/**
 * EPIC-P101 T101.27 — Feature swarm (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerSwarmRoutes } from "./presentation/swarm.routes.ts";

export interface SwarmDeps {
  readonly featureName: "swarm";
}

export interface SwarmFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createSwarmFeature(deps: SwarmDeps): SwarmFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerSwarmRoutes(app, ctx as never);
    },
  };
}
