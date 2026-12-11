import type { FastifyInstance } from "fastify";
import type { GitGraphApi } from "../application/ports.ts";
import { projectTarget, type ProjectPathGuard, type ProjectTargetDeps } from "../../../platform/project-target.ts";

/**
 * ADR-0071: Git-Commit-Graph — gleiche Zielwahl wie `/api/graph` (`session=`/`project=`).
 * T106.67: schmales Deps-Interface (P112 N5).
 */
export type GitGraphRouteDeps = ProjectTargetDeps;

export function registerGitGraphRoutes(
  app: FastifyInstance,
  deps: GitGraphRouteDeps,
  api: GitGraphApi,
  isProjectPathAllowed: ProjectPathGuard,
): void {
  app.get("/api/git-graph", async (req, reply) => {
    const root = await projectTarget(deps, req, reply, isProjectPathAllowed);
    if (!root) return;
    return api.build(root);
  });
}
