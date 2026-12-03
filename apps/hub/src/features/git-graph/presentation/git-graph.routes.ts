import type { FastifyInstance } from "fastify";
import { buildGitGraph } from "@ancientvoid/core";
import { projectTarget } from "../../../platform/project-target.ts";
import type { RouteContext } from "../../../route-context.ts";

/**
 * ADR-0071: Git-Commit-Graph — gleiche Zielwahl wie `/api/graph` (`session=`/`project=`).
 */
export function registerGitGraphRoutes(app: FastifyInstance, ctx: RouteContext): void {
  app.get("/api/git-graph", async (req, reply) => {
    const root = await projectTarget(ctx, req, reply);
    if (!root) return;
    return buildGitGraph(root);
  });
}
