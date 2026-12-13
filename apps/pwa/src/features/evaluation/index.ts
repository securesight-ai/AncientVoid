import type { EvaluationClient, EvaluationShell } from "./application/ports.ts";
import { resetEvaluation, wireEvaluation } from "./application/frame.ts";
import { EvaluationPage } from "./presentation/EvaluationPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface EvaluationFeatureDeps {
  api: EvaluationClient;
  shell: EvaluationShell;
}

export interface EvaluationFeature {
  EvaluationPage: typeof EvaluationPage;
}

export function createEvaluationFeature(deps: EvaluationFeatureDeps): EvaluationFeature {
  resetEvaluation();
  wireEvaluation({ api: deps.api, shell: deps.shell });
  return { EvaluationPage };
}
