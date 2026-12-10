/**
 * EPIC-P106 T106.5 — Git-Graph-Feature (ADR-0146). D4: ein Parameter, Felder Pflicht.
 */
import type { FastifyInstance } from "fastify";
import type { GitGraphApi } from "./application/ports.ts";
import type { ProjectPathGuard } from "../../platform/project-target.ts";
import { registerGitGraphRoutes } from "./presentation/git-graph.routes.ts";
import type { RouteContext } from "../../route-context.ts";

export interface GitGraphDeps {
  api: GitGraphApi;
  /** EPIC-P106 T106.41: Pfadprüfung aus workspace, gebunden in composition. */
  isProjectPathAllowed: ProjectPathGuard;
}

export interface GitGraphFeature {
  api: GitGraphApi;
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createGitGraphFeature(deps: GitGraphDeps): GitGraphFeature {
  const { api } = deps;
  return {
    api,
    registerRoutes(app, ctx) {
      registerGitGraphRoutes(app, ctx, api, deps.isProjectPathAllowed);
    },
  };
}
