/**
 * EPIC-P106 T106.47: öffentliche Tür des runs-Features — nur für Hub-Komposition und Routen.
 * EPIC-P112 T112.35: RunsIo-Defaults (node:* hinter Ports); presentation ohne I/O.
 */
import { setRunsIoDefaults } from "./application/io-defaults.ts";
import type { RunsApi } from "./application/api.ts";
import { deriveTurnMetrics } from "./application/derive.ts";
import { estimateRun } from "./application/estimate.ts";
import { evalRunValues, summariseSeries } from "./application/evaluation-summary.ts";
import { measureEvaluationPhase, readEvaluation } from "./application/evaluation.ts";
import { TurnMetricStore } from "./application/turn-metric-store.ts";
import type { RunsDb, RunsIo } from "./application/ports.ts";
import { createNodeRunsIo } from "./infrastructure/node-io.ts";
import { registerRunsRoutes } from "./presentation/runs.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultRunsIo(): RunsIo {
  return createNodeRunsIo();
}

setRunsIoDefaults(defaultRunsIo());

export type { RunsApi } from "./application/api.ts";
export type { RunsDb, RunsIo } from "./application/ports.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface RunsPorts {
  /** Die Messwerte-Ablage `turn_metrics` — von der Composition mit dem einen Hub-Griff erfüllt. */
  db: RunsDb;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeRunsIo()`. */
  io: RunsIo;
}

export function createRunsFeature(ports: RunsPorts): RunsApi {
  setRunsIoDefaults(ports.io);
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
