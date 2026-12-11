import type { FastifyReply, FastifyRequest } from "fastify";
import { resolve } from "node:path";

/** Pfadprüfung (AC-P1.5-5) — Form für Parameter; Implementierung liegt in workspace. */
export type ProjectPathGuard = (projectPath: string, roots: readonly string[]) => Promise<boolean>;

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
 * Die Pfadprüfung kommt als Parameter (EPIC-P106 T106.41) — platform darf die
 * Feature-Oberfläche/infrastructure nicht importieren.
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
