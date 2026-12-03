/**
 * EPIC-P101 T101.27 — Feature mockups (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerMockupsRoutes } from "./presentation/mockups.routes.ts";

export interface MockupsDeps {
  readonly featureName: "mockups";
}

export interface MockupsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createMockupsFeature(deps: MockupsDeps): MockupsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerMockupsRoutes(app, ctx as never);
    },
  };
}
