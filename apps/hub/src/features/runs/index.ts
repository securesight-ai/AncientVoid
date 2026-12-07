/** EPIC-P106 T106.47: öffentliche Tür des runs-Features — nur für Hub-Komposition und Routen. */
import type { RunsApi } from "./application/api.ts";
import { deriveTurnMetrics } from "./application/derive.ts";
import { estimateRun } from "./application/estimate.ts";
import { evalRunValues, summariseSeries } from "./application/evaluation-summary.ts";
import { measureEvaluationPhase, readEvaluation } from "./application/evaluation.ts";
import { TurnMetricStore } from "./application/turn-metric-store.ts";
import type { RunsDb } from "./application/ports.ts";

export type { RunsApi } from "./application/api.ts";
export type { RunsDb, RunsEventLog } from "./application/ports.ts";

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
