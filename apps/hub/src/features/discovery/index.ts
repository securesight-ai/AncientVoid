/**
 * EPIC-P101 T101.27 — Feature discovery (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerDiscoveryRoutes } from "./presentation/discovery.routes.ts";

export interface DiscoveryDeps {
  readonly featureName: "discovery";
}

export interface DiscoveryFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createDiscoveryFeature(deps: DiscoveryDeps): DiscoveryFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerDiscoveryRoutes(app, ctx as never);
    },
  };
}
