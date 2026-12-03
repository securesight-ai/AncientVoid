/**
 * EPIC-P101 T101.27 — Feature aimetrics (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerAiMetricsRoutes } from "./presentation/aimetrics.routes.ts";

export interface AimetricsDeps {
  readonly featureName: "aimetrics";
}

export interface AimetricsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createAimetricsFeature(deps: AimetricsDeps): AimetricsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerAiMetricsRoutes(app, ctx as never);
    },
  };
}
