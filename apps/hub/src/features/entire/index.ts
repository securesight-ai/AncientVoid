/**
 * EPIC-P101 T101.27 — Feature entire (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerEntireRoutes } from "./presentation/entire.routes.ts";

export interface EntireDeps {
  readonly featureName: "entire";
}

export interface EntireFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createEntireFeature(deps: EntireDeps): EntireFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerEntireRoutes(app, ctx as never);
    },
  };
}
