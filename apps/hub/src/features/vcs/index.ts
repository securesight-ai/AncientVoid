/**
 * EPIC-P101 T101.27 — Feature vcs (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerVcsRoutes } from "./presentation/vcs.routes.ts";

export interface VcsDeps {
  readonly featureName: "vcs";
}

export interface VcsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createVcsFeature(deps: VcsDeps): VcsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerVcsRoutes(app, ctx as never);
    },
  };
}
