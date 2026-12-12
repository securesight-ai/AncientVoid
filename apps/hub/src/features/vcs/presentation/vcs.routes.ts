import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { VcsApi } from "../application/ports.ts";

/** Zielwahl aus workspace, gebunden in composition (P112 T112.10): Ordner oder `null`, wenn sie selbst geantwortet hat. */
type ProjectTarget = (req: FastifyRequest, reply: FastifyReply) => Promise<string | null>;

/**
 * ADR-0138: verfügbare VCS-Surfaces für Session-Karten.
 * Zielwahl wie `/api/git-graph` (`session=` / `project=`).
 * T106.67: schmales Deps-Interface (P112 N5).
 */
export interface VcsRouteDeps {
  projectTarget: ProjectTarget;
  /** true, wenn die Session an Forge gekoppelt ist. */
  forgeLinked: (sessionId: string) => boolean;
}

export function registerVcsRoutes(app: FastifyInstance, deps: VcsRouteDeps, api: VcsApi): void {
  app.get("/api/vcs-surfaces", async (req, reply) => {
    const root = await deps.projectTarget(req, reply);
    if (!root) return;
    const q = req.query as { session?: string };
    const forgeLinked = Boolean(q.session && deps.forgeLinked(q.session));
    return api.list({ root, forgeLinked });
  });
}
