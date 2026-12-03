/**
 * EPIC-P101 T101.27 — Feature connections (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerConnectionRoutes } from "./presentation/connections.routes.ts";

export interface ConnectionsDeps {
  readonly featureName: "connections";
}

export interface ConnectionsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createConnectionsFeature(deps: ConnectionsDeps): ConnectionsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerConnectionRoutes(app, ctx as never);
    },
  };
}
