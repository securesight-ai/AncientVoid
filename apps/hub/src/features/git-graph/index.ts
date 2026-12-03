/**
 * EPIC-P101 T101.27 — Feature git-graph (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerGitGraphRoutes } from "./presentation/git-graph.routes.ts";

export interface GitGraphDeps {
  readonly featureName: "git-graph";
}

export interface GitGraphFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createGitGraphFeature(deps: GitGraphDeps): GitGraphFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerGitGraphRoutes(app, ctx as never);
    },
  };
}
