import type { FastifyInstance } from "fastify";
import type { GitGraphApi } from "../application/ports.ts";
import { projectTarget } from "../../../platform/project-target.ts";
import type { RouteContext } from "../../../route-context.ts";

/**
 * ADR-0071: Git-Commit-Graph — gleiche Zielwahl wie `/api/graph` (`session=`/`project=`).
 */
export function registerGitGraphRoutes(app: FastifyInstance, ctx: RouteContext, api: GitGraphApi): void {
  app.get("/api/git-graph", async (req, reply) => {
    const root = await projectTarget(ctx, req, reply);
    if (!root) return;
    return api.build(root);
  });
}
