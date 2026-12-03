/**
 * EPIC-P101 T101.27 — Feature inference (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerInferenceRoutes, registerInferenceModelRoutes } from "./presentation/inference.routes.ts";

export interface InferenceDeps {
  readonly featureName: "inference";
}

export interface InferenceFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createInferenceFeature(deps: InferenceDeps): InferenceFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerInferenceRoutes(app, ctx as never);
      registerInferenceModelRoutes(app, ctx as never);
    },
  };
}
