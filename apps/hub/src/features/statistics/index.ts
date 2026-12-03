/**
 * EPIC-P101 T101.27 — Feature statistics (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerStatisticsRoutes } from "./presentation/statistics.routes.ts";

export interface StatisticsDeps {
  readonly featureName: "statistics";
}

export interface StatisticsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createStatisticsFeature(deps: StatisticsDeps): StatisticsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerStatisticsRoutes(app, ctx as never);
    },
  };
}
