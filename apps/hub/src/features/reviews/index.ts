/**
 * EPIC-P101 T101.27 — Feature reviews (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerReviewsRoutes } from "./presentation/reviews.routes.ts";

export interface ReviewsDeps {
  readonly featureName: "reviews";
}

export interface ReviewsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createReviewsFeature(deps: ReviewsDeps): ReviewsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerReviewsRoutes(app, ctx as never);
    },
  };
}
