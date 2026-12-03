import type { FastifyReply, FastifyRequest } from "fastify";
import { resolve } from "node:path";
import { isProjectPathAllowed } from "@ancientvoid/core";
import type { RouteContext } from "../route-context.ts";

/**
 * Zielwahl der Git-Seite (`session=` oder `project=`, ADR-0071): liefert den
 * Ordner oder beantwortet die Anfrage selbst und liefert `null`.
 */
export async function projectTarget(ctx: RouteContext, req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
  const { projectRoots, session: sessions } = ctx;
  const q = req.query as { session?: string; project?: string };
  if (q.session) {
    const record = sessions.get(q.session);
    const root = record ? sessions.workdirOf(q.session) : undefined;
    if (!record || !root) {
      await reply.code(404).send({ error: "unknown session" });
      return null;
    }
    return root;
  }
  if (q.project) {
    if (!(await isProjectPathAllowed(q.project, projectRoots))) {
      await reply.code(422).send({ error: "project path is outside the configured projectRoots" });
      return null;
    }
    return resolve(q.project);
  }
  await reply.code(400).send({ error: "session or project query param required" });
  return null;
}
