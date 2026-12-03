/**
 * EPIC-P101 T101.27 — Feature runs (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerRunsRoutes } from "./presentation/runs.routes.ts";

export interface RunsDeps {
  readonly featureName: "runs";
}

export interface RunsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createRunsFeature(deps: RunsDeps): RunsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerRunsRoutes(app, ctx as never);
    },
  };
}
