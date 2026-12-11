import type { FastifyInstance } from "fastify";
import { projectTarget, type ProjectPathGuard, type ProjectTargetDeps } from "../../../platform/project-target.ts";
import type { VcsApi } from "../application/ports.ts";

/**
 * ADR-0138: verfügbare VCS-Surfaces für Session-Karten.
 * Zielwahl wie `/api/git-graph` (`session=` / `project=`).
 * T106.67: schmales Deps-Interface (P112 N5).
 */
export interface VcsRouteDeps extends ProjectTargetDeps {
  /** true, wenn die Session an Forge gekoppelt ist. */
  forgeLinked: (sessionId: string) => boolean;
}

export function registerVcsRoutes(app: FastifyInstance, deps: VcsRouteDeps, api: VcsApi, isProjectPathAllowed: ProjectPathGuard): void {
  app.get("/api/vcs-surfaces", async (req, reply) => {
    const root = await projectTarget(deps, req, reply, isProjectPathAllowed);
    if (!root) return;
    const q = req.query as { session?: string };
    const forgeLinked = Boolean(q.session && deps.forgeLinked(q.session));
    return api.list({ root, forgeLinked });
  });
}
