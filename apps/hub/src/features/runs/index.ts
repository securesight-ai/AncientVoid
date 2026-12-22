/**
 * EPIC-P106 T106.47: öffentliche Tür des runs-Features — nur für Hub-Komposition und Routen.
 * EPIC-P112 T112.35: presentation ohne I/O. T112.142: der Eval-Launcher liegt in application.
 */
import type { RunsApi } from "./application/api.ts";
import { deriveTurnMetrics } from "./application/derive.ts";
import { estimateRun } from "./application/estimate.ts";
import { evalRunValues, summariseSeries } from "./application/evaluation-summary.ts";
import { measureEvaluationPhase, readEvaluation } from "./application/evaluation.ts";
import { TurnMetricStore } from "./infrastructure/turn-metric-store.ts";
import type { Clock, Ids, RunsDb, RunsIo } from "./application/ports.ts";
import { createNodeClock, createNodeIds, createNodeRunsIo } from "./infrastructure/node-io.ts";
import { registerRunsRoutes } from "./presentation/runs.routes.ts";

export function defaultRunsIo(): RunsIo {
  return createNodeRunsIo();
}

export function defaultRunsClock(): Clock {
  return createNodeClock();
}

export function defaultRunsIds(): Ids {
  return createNodeIds();
}

export type { RunsApi, RunsLauncher } from "./application/api.ts";
export type { Clock, Ids, RunsDb, RunsIo } from "./application/ports.ts";
export type { RunsRouteDeps } from "./presentation/runs.routes.ts";
export type { EvaluationLauncherDeps } from "./application/evaluation-launcher.ts";
export { createEvaluationLauncher } from "./application/evaluation-launcher.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface RunsPorts {
  /** Die Messwerte-Ablage `turn_metrics` — von der Composition mit dem einen Hub-Griff erfüllt. */
  db: RunsDb;
}

export function createRunsFeature(ports: RunsPorts): RunsApi {
  return {
    turnMetrics: new TurnMetricStore(ports.db),
    deriveTurnMetrics,
    estimateRun,
    readEvaluation,
    measureEvaluationPhase,
    evalRunValues,
    summariseSeries,
  };
}

export { registerRunsRoutes };
