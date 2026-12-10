import type { FastifyInstance } from "fastify";
import { projectTarget, type ProjectPathGuard } from "../../../platform/project-target.ts";
import type { RouteContext } from "../../../route-context.ts";
import type { VcsApi } from "../application/ports.ts";

/**
 * ADR-0138: verfügbare VCS-Surfaces für Session-Karten.
 * Zielwahl wie `/api/git-graph` (`session=` / `project=`).
 */
export function registerVcsRoutes(app: FastifyInstance, ctx: RouteContext, api: VcsApi, isProjectPathAllowed: ProjectPathGuard): void {
  app.get("/api/vcs-surfaces", async (req, reply) => {
    const root = await projectTarget(ctx, req, reply, isProjectPathAllowed);
    if (!root) return;
    const q = req.query as { session?: string };
    const forgeLinked = q.session && ctx.deps.forge ? ctx.deps.forge.store.getLink(q.session) !== null : false;
    return api.list({ root, forgeLinked });
  });
}
