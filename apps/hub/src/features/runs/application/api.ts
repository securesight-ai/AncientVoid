/**
 * Öffentliche Formen des runs-Features (EPIC-P106 T106.47). Verbraucher — Routen,
 * Composition, die sessions-Hafen `runs` — halten sich an diese Typen, nie an die
 * Implementierungsdateien.
 */
import type { EvalLaunch, EvalLaunchList, RunEstimate, TurnMetric } from "@ancientvoid/contracts";
import type { deriveTurnMetrics } from "./derive.ts";
import type { estimateRun } from "./estimate.ts";
import type { evalRunValues, summariseSeries } from "./evaluation-summary.ts";
import type { measureEvaluationPhase, readEvaluation } from "./evaluation.ts";

/**
 * EPIC-P117 T117.16: the one measurement store `turn_metrics`. Its SQL belongs to the infrastructure
 * layer (`check:architektur`); routes, composition and the sessions harbour `runs` hold this type only.
 */
export interface TurnMetricStoreApi {
  /** Replaces a session's rows (idempotent: same events → same rows). */
  replaceSession(sessionId: string, turns: readonly TurnMetric[]): void;
  hasSession(sessionId: string): boolean;
  listBySession(sessionId: string): TurnMetric[];
  estimate(adapter: string, model: string | null, sessionId?: string): RunEstimate;
  /** Per adapter+model: counts and typical duration, for the status/report views. */
  summary(): { adapter: string; model: string | null; turns: number; medianMs: number | null }[];
}

/**
 * EPIC-P112 T112.142: der Eval-Launcher der Routen — Presets und Journale lesen, einen
 * Messlauf starten. `null` aus `start` heißt: Preset unbekannt.
 */
export interface RunsLauncher {
  list(): Promise<EvalLaunchList>;
  start(presetId: string, enqueue?: boolean): Promise<EvalLaunch | null>;
  close(): void;
}

export interface RunsApi {
  /** Die eine Messwerte-Ablage des Laufs (Weg B1: eine Instanz, nicht eine pro Aufruf). */
  readonly turnMetrics: TurnMetricStoreApi;
  readonly deriveTurnMetrics: typeof deriveTurnMetrics;
  readonly estimateRun: typeof estimateRun;
  readonly readEvaluation: typeof readEvaluation;
  readonly measureEvaluationPhase: typeof measureEvaluationPhase;
  readonly evalRunValues: typeof evalRunValues;
  readonly summariseSeries: typeof summariseSeries;
}
