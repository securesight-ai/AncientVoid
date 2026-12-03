/**
 * EPIC-P101 T101.27 — Feature code (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerCodeRoutes } from "./presentation/code.routes.ts";

export interface CodeDeps {
  readonly featureName: "code";
}

export interface CodeFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createCodeFeature(deps: CodeDeps): CodeFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerCodeRoutes(app, ctx as never);
    },
  };
}
