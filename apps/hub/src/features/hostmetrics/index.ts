/**
 * EPIC-P101 T101.27 — Feature hostmetrics (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerHostMetricsRoutes } from "./presentation/hostmetrics.routes.ts";

export interface HostmetricsDeps {
  readonly featureName: "hostmetrics";
}

export interface HostmetricsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createHostmetricsFeature(deps: HostmetricsDeps): HostmetricsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerHostMetricsRoutes(app, ctx as never);
    },
  };
}
