/**
 * EPIC-P101 T101.27 — Feature harness (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerHarnessRoutes } from "./presentation/harness.routes.ts";

export interface HarnessDeps {
  readonly featureName: "harness";
}

export interface HarnessFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createHarnessFeature(deps: HarnessDeps): HarnessFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerHarnessRoutes(app, ctx as never);
    },
  };
}
