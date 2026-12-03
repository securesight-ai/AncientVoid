/**
 * EPIC-P101 T101.27 — Feature push (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerPushRoutes } from "./presentation/push.routes.ts";

export interface PushDeps {
  readonly featureName: "push";
}

export interface PushFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createPushFeature(deps: PushDeps): PushFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerPushRoutes(app, ctx as never);
    },
  };
}
