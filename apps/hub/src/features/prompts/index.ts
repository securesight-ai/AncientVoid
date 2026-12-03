/**
 * EPIC-P101 T101.27 — Feature prompts (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerPromptsRoutes } from "./presentation/prompts.routes.ts";

export interface PromptsDeps {
  readonly featureName: "prompts";
}

export interface PromptsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createPromptsFeature(deps: PromptsDeps): PromptsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerPromptsRoutes(app, ctx as never);
    },
  };
}
