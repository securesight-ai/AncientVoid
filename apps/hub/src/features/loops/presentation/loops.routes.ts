import type { FastifyInstance } from "fastify";
import type { LoopInfo, LoopOnboardResult } from "@ancientvoid/contracts";
import type { LoopRegistry } from "../application/registry.ts";

const ONBOARD_TIMEOUT_MS = 180_000;

/**
 * Die Häfen der Loops-Routen (ADR-0146): Registry, Dark-Factory-Status und
 * Workspace-Pfadprüfung kommen aus der Komposition.
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */
export interface LoopsRouteDeps {
  loops: LoopRegistry;
  projectRoots: readonly string[];
  darkFactory: { status(): object } | undefined;
  darkTriggers: { errors(): Record<string, unknown> } | undefined;
  isProjectPathAllowed: (projectPath: string, roots: readonly string[]) => Promise<boolean>;
}

/** EPIC-P19: welche Loops es gibt und ob sie startbar sind. Keine Secrets, nur Fähigkeiten und Gründe. */
export function registerLoopsRoutes(app: FastifyInstance, deps: LoopsRouteDeps): void {
  const { loops, projectRoots, darkFactory, darkTriggers, isProjectPathAllowed } = deps;

  app.get("/api/loops", async (): Promise<LoopInfo[]> => loops.list());

  // ADR-0142: die Ziele eines Loops im Projekt — gelesen, nicht getippt. Lesend (Policy `read`);
  // der Pfad nur innerhalb der projectRoots, wie beim Session-Start.
  app.get<{ Params: { id: string }; Querystring: { project?: string } }>("/api/loops/:id/targets", async (req, reply) => {
    const project = req.query.project;
    if (!project) return reply.code(400).send({ error: "project fehlt" });
    if (!(await isProjectPathAllowed(project, projectRoots))) return reply.code(422).send({ error: "project path is outside the configured projectRoots" });
    const connector = loops.connector(req.params.id);
    if (!connector) return reply.code(404).send({ error: "unbekannter Loop" });
    if (!connector.listTargets) return reply.code(404).send({ error: `Loop „${req.params.id}“ listet keine Ziele — das Ziel wird getippt` });
    return connector.listTargets(project);
  });

  // EPIC-P91 (ADR-0129 §4): Not-Aus, Limits und Laufhistorie — nur lesend; geschaltet wird in der Hub-Config.
  app.get("/api/dark-factory", async (_req, reply) => {
    if (!darkFactory) return reply.code(501).send({ error: "Dark Factory ist auf diesem Hub nicht eingerichtet." });
    return { ...darkFactory.status(), triggerErrors: darkTriggers?.errors() ?? {} };
  });

  // Ein Onboarding gleichzeitig: es startet Container auf dem Host. Das Geheimnis liegt nur in diesem Aufruf.
  let busy = false;
  app.post<{ Params: { id: string }; Body: { options?: Record<string, string>; secret?: string } }>("/api/loops/:id/onboard", async (req, reply): Promise<LoopOnboardResult> => {
    const connector = loops.connector(req.params.id);
    const onboarding = connector?.capabilities().onboarding;
    if (!connector?.onboard || !onboarding) {
      reply.code(404);
      return { ok: false, detail: "Dieser Loop braucht keine Einrichtung pro Repo" };
    }
    const { options, secret } = req.body ?? {};
    if (typeof options !== "object" || options === null || (onboarding.secret && (typeof secret !== "string" || !secret.trim()))) {
      reply.code(400);
      return { ok: false, detail: onboarding.secret ? `${onboarding.secret.label} fehlt` : "Angaben fehlen" };
    }
    if (busy) {
      reply.code(409);
      return { ok: false, detail: "Es läuft schon eine Einrichtung" };
    }
    busy = true;
    try {
      const result = await connector.onboard({ options, ...(secret === undefined ? {} : { secret }) }, AbortSignal.timeout(ONBOARD_TIMEOUT_MS));
      if (!result.ok) reply.code(422);
      return result;
    } finally {
      busy = false;
    }
  });
}
