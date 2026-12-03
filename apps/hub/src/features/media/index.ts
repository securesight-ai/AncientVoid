/**
 * EPIC-P101 T101.27 — Feature media (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerMediaRoutes } from "./presentation/media.routes.ts";

export interface MediaDeps {
  readonly featureName: "media";
}

export interface MediaFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createMediaFeature(deps: MediaDeps): MediaFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerMediaRoutes(app, ctx as never);
    },
  };
}
