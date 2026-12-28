import type {
  EvalLaunch,
  EvalLaunchList,
  EvalSeriesList,
  EvalSeriesSummary,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { EvaluationClient } from "../application/ports.ts";

/** Feature-eigene Evaluation-HTTP-Methoden (T112.70). */
export function createEvaluationHttpClient({ api }: Http): EvaluationClient {
  return {
    evaluationSeries: () => api<EvalSeriesList>("/api/evaluation/series"),
    evaluationRuns: () => api<EvalLaunchList>("/api/evaluation/runs"),
    startEvaluation: (preset, enqueue) =>
      api<EvalLaunch>("/api/evaluation/runs", { method: "POST", body: JSON.stringify({ preset, ...(enqueue && { enqueue }) }) }),
    evaluationSummary: (series, repo) =>
      api<EvalSeriesSummary>(
        `/api/evaluation/series/${encodeURIComponent(series)}${repo === undefined ? "" : `?repo=${encodeURIComponent(repo)}`}`,
      ),
    projects: () => api<{ projects: { path: string; name: string }[]; warnings: unknown[] }>("/api/projects"),
  };
}
