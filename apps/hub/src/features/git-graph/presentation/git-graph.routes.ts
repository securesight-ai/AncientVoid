import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { GitGraphApi } from "../application/ports.ts";

/** Zielwahl aus workspace, gebunden in composition (P112 T112.10): Ordner oder `null`, wenn sie selbst geantwortet hat. */
type ProjectTarget = (req: FastifyRequest, reply: FastifyReply) => Promise<string | null>;

/**
 * ADR-0071: Git-Commit-Graph — gleiche Zielwahl wie `/api/graph` (`session=`/`project=`).
 * T106.67: schmales Deps-Interface (P112 N5).
 */
export interface GitGraphRouteDeps {
  projectTarget: ProjectTarget;
}

export function registerGitGraphRoutes(app: FastifyInstance, deps: GitGraphRouteDeps, api: GitGraphApi): void {
  app.get("/api/git-graph", async (req, reply) => {
    const root = await deps.projectTarget(req, reply);
    if (!root) return;
    return api.build(root);
  });
}
