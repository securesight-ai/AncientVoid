import type {
  EvalLaunch,
  EvalLaunchList,
  EvalSeriesList,
  EvalSeriesSummary,
} from "@ancientvoid/contracts";

/** Port: Evaluation-HTTP ohne shared/api. */
export interface EvaluationClient {
  evaluationSeries: () => Promise<EvalSeriesList>;
  evaluationRuns: () => Promise<EvalLaunchList>;
  startEvaluation: (preset: string) => Promise<EvalLaunch>;
  evaluationSummary: (series: string, repo?: string) => Promise<EvalSeriesSummary>;
  projects: () => Promise<{ projects: { path: string; name: string }[]; warnings: unknown[] }>;
}

export interface EvaluationShell {
  sessionHash: (sessionId: string, hostId?: string | null, seq?: number | null) => string;
}
