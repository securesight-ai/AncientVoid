/**
 * EPIC-P106 T106.47: verdrahtet `runs`. Die eine Messwerte-Ablage des Laufs entsteht hier —
 * sessions bekommt sie durch seine `runs`-Hafen, die Routen lesen Serien über dieselbe API
 * (Weg B1: Instanz-Identität zählt, nicht eine Ablage pro Aufruf).
 * EPIC-P112 T112.142: der Eval-Launcher gehört zu den Routen, nicht zu dieser API; seine
 * Umgebung, Uhr, Zufall und seinen I/O bindet nur die Composition, den Fehlerkanal der Aufrufer.
 * Der optionale Zustand „Hub ohne Datenverzeichnis“ bleibt hier: dann gibt es keinen Launcher.
 */
import type { FastifyInstance } from "fastify";
import {
  createEvaluationLauncher,
  createRunsFeature,
  defaultRunsClock,
  defaultRunsIds,
  defaultRunsIo,
  registerRunsRoutes,
  type EvaluationLauncherDeps,
  type RunsApi,
  type RunsDb,
  type RunsLauncher,
  type RunsRouteDeps,
} from "../features/runs/index.ts";

export function wireRuns(db: RunsDb): RunsApi {
  return createRunsFeature({ db });
}

export function wireRunsLauncher(deps: { dataDir: string | undefined; log: EvaluationLauncherDeps["log"] }): {
  registerRoutes(app: FastifyInstance, deps: Pick<RunsRouteDeps, "sessions">): void;
} {
  const launcher: RunsLauncher | null = deps.dataDir === undefined
    ? null
    : createEvaluationLauncher({ dataDir: deps.dataDir, log: deps.log, io: defaultRunsIo(), env: process.env, clock: defaultRunsClock(), ids: defaultRunsIds() });
  return { registerRoutes: (app, { sessions }) => registerRunsRoutes(app, { sessions, launcher }) };
}
