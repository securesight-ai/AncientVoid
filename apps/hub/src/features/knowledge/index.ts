/**
 * EPIC-P101 T101.27 — Feature knowledge (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerKnowledgeRoutes } from "./presentation/knowledge.routes.ts";

export interface KnowledgeDeps {
  readonly featureName: "knowledge";
}

export interface KnowledgeFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createKnowledgeFeature(deps: KnowledgeDeps): KnowledgeFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerKnowledgeRoutes(app, ctx as never);
    },
  };
}
