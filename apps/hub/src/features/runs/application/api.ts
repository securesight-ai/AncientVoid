/**
 * Öffentliche Formen des runs-Features (EPIC-P106 T106.47). Verbraucher — Routen,
 * Composition, die sessions-Hafen `runs` — halten sich an diese Typen, nie an die
 * Implementierungsdateien.
 */
import type { deriveTurnMetrics } from "./derive.ts";
import type { estimateRun } from "./estimate.ts";
import type { evalRunValues, summariseSeries } from "./evaluation-summary.ts";
import type { measureEvaluationPhase, readEvaluation } from "./evaluation.ts";
import type { TurnMetricStore } from "./turn-metric-store.ts";

export interface RunsApi {
  /** Die eine Messwerte-Ablage des Laufs (Weg B1: eine Instanz, nicht eine pro Aufruf). */
  readonly turnMetrics: TurnMetricStore;
  readonly deriveTurnMetrics: typeof deriveTurnMetrics;
  readonly estimateRun: typeof estimateRun;
  readonly readEvaluation: typeof readEvaluation;
  readonly measureEvaluationPhase: typeof measureEvaluationPhase;
  readonly evalRunValues: typeof evalRunValues;
  readonly summariseSeries: typeof summariseSeries;
}
