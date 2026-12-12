import type { FastifyReply, FastifyRequest } from "fastify";
import { resolve } from "node:path";
import type { ProjectPathGuard } from "../application/api.ts";

/** Ports der Zielwahl (T106.67) — schmales Deps-Interface statt Sammelkontext. */
export interface ProjectTargetDeps {
  projectRoots: readonly string[];
  sessions: {
    get(id: string): unknown;
    workdirOf(id: string): string | undefined;
  };
}

/**
 * Zielwahl der Git-Seite (`session=` oder `project=`, ADR-0071): liefert den
 * Ordner oder beantwortet die Anfrage selbst und liefert `null`.
 * Eigentümer ist workspace (P112 T112.10); andere Features bekommen die
 * gebundene Form `(req, reply)` aus composition.
 */
export async function projectTarget(
  deps: ProjectTargetDeps,
  req: FastifyRequest,
  reply: FastifyReply,
  isProjectPathAllowed: ProjectPathGuard,
): Promise<string | null> {
  const { projectRoots, sessions } = deps;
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
