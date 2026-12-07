import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { resolve } from "node:path";
import type { ReleaseNotesApi } from "../application/api.ts";
import type { ReleaseNotesTargets } from "../application/ports.ts";
import { ReleaseNotesNotFoundError } from "../domain/errors.ts";

/**
 * ADR-0093: Release-Notes aus dem lokalen Git-Verlauf — Zielwahl wie
 * `/api/git-graph` (`session=`/`project=`). Liste klein (keine Bodies, K5-Geist),
 * Detail je Merge-SHA on demand.
 */
export function registerReleaseNotesRoutes(app: FastifyInstance, api: ReleaseNotesApi, targets: ReleaseNotesTargets): void {
  async function target(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const q = req.query as { session?: string; project?: string };
    if (q.session) {
      const root = targets.workdirOfSession(q.session);
      if (!root) {
        await reply.code(404).send({ error: "unknown session" });
        return null;
      }
      return root;
    }
    if (q.project) {
      if (!(await targets.isProjectAllowed(q.project))) {
        await reply.code(422).send({ error: "project path is outside the configured projectRoots" });
        return null;
      }
      return resolve(q.project);
    }
    await reply.code(400).send({ error: "session or project query param required" });
    return null;
  }

  app.get("/api/release-notes", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    const q = req.query as { limit?: string };
    const limit = q.limit ? Number(q.limit) : NaN;
    return api.list(root, Number.isFinite(limit) && limit > 0 ? limit : undefined);
  });

  app.get("/api/release-notes/detail", async (req, reply) => {
    const root = await target(req, reply);
    if (!root) return;
    const q = req.query as { merge?: string };
    if (!q.merge) {
      await reply.code(400).send({ error: "merge query param required" });
      return;
    }
    try {
      return await api.detail(root, q.merge);
    } catch (err) {
      if (err instanceof ReleaseNotesNotFoundError) {
        await reply.code(404).send({ error: err.message });
        return;
      }
      throw err;
    }
  });
}
