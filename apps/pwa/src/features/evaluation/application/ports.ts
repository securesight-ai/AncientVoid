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
  startEvaluation: (preset: string, enqueue?: boolean) => Promise<EvalLaunch>;
  evaluationSummary: (series: string, repo?: string) => Promise<EvalSeriesSummary>;
  projects: () => Promise<{ projects: { path: string; name: string }[]; warnings: unknown[] }>;
}

export interface EvaluationShell {
  readSnapshot(): { rows: import("../domain/harness-ranking.ts").Result[]; date: string; source: string } | null;
  importSnapshot(file: File): Promise<NonNullable<ReturnType<EvaluationShell["readSnapshot"]>>>;
  available(): string[];
  choose(adapter: string, model: string, effort: string): Promise<void>;
  sessionHash: (sessionId: string, hostId?: string | null, seq?: number | null) => string;
}
