/**
 * EPIC-P106 T106.5 — Git-Graph-Feature (ADR-0146). D4: ein Parameter, Felder Pflicht.
 */
import type { FastifyInstance } from "fastify";
import type { GitGraphApi } from "./application/ports.ts";
import { registerGitGraphRoutes, type GitGraphRouteDeps } from "./presentation/git-graph.routes.ts";

export interface GitGraphDeps {
  api: GitGraphApi;
}

export interface GitGraphFeature {
  api: GitGraphApi;
  registerRoutes(app: FastifyInstance, deps: GitGraphRouteDeps): void;
}

export function createGitGraphFeature(deps: GitGraphDeps): GitGraphFeature {
  const { api } = deps;
  return {
    api,
    registerRoutes(app, routeDeps) {
      registerGitGraphRoutes(app, routeDeps, api);
    },
  };
}
