/**
 * EPIC-P101 T101.27 — Feature loops (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerLoopsRoutes } from "./presentation/loops.routes.ts";

export interface LoopsDeps {
  readonly featureName: "loops";
}

export interface LoopsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createLoopsFeature(deps: LoopsDeps): LoopsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerLoopsRoutes(app, ctx as never);
    },
  };
}
