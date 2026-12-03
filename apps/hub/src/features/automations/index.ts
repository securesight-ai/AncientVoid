/**
 * EPIC-P101 T101.27 — Feature automations (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerAutomationsRoutes } from "./presentation/automations.routes.ts";

export interface AutomationsDeps {
  readonly featureName: "automations";
}

export interface AutomationsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createAutomationsFeature(deps: AutomationsDeps): AutomationsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerAutomationsRoutes(app, ctx as never);
    },
  };
}
