/**
 * EPIC-P101 T101.27 — Feature fleet (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerFleetProxy } from "./presentation/fleet-proxy.ts";
import { registerFleetRoutes } from "./presentation/fleet.routes.ts";

export interface FleetDeps {
  readonly featureName: "fleet";
}

export interface FleetFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createFleetFeature(deps: FleetDeps): FleetFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerFleetProxy(app, ctx as never);
      registerFleetRoutes(app, ctx as never);
    },
  };
}
