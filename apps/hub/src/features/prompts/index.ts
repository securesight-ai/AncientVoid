/**
 * EPIC-P112 T112.31 — öffentliche Tür von prompts (D4).
 * Enhance/Kontext ohne presentation-I/O.
 */
import type { PromptsIo } from "./application/ports.ts";
import { createNodePromptsIo } from "./infrastructure/node-io.ts";
import { registerPromptsRoutes } from "./presentation/prompts.routes.ts";

export function defaultPromptsIo(): PromptsIo {
  return createNodePromptsIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface PromptsFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodePromptsIo()`. */
  io: PromptsIo;
  /** Prozessumgebung der CLI-One-Shots (dsh, pi) — die Composition bindet die Prozessumgebung. */
  env: NodeJS.ProcessEnv;
  /** Netzfunktion des lokalen Modells — die Composition bindet die globale `fetch`. */
  fetch: typeof fetch;
}

/** D4: genau ein Parameter. */
export function createPromptsFeature(deps: PromptsFeatureDeps): PromptsFeatureDeps {
  return { io: deps.io, env: deps.env, fetch: deps.fetch };
}

export type { PromptsIo } from "./application/ports.ts";
export {
  cleanLocalAnswer,
  enhanceFlavorFor,
  enhancePrompt,
  localModelState,
  opencodeEnhanceArgs,
  parseClaudeEnhanceOutput,
  parseCodexEnhanceOutput,
  parseDshEnhanceOutput,
  parseOpencodeEnhanceOutput,
  RewriteFailed,
  type EnhanceFlavor,
  type LocalRewriteModel,
  type OneShotRunner,
} from "./application/enhance.ts";
export { appendOptimizerFeedback, readOptimizerFeedback } from "./application/optimizer-feedback.ts";
export { projectContext, PROJECT_CONTEXT_MAX } from "./application/project-context.ts";
export { repoFacts, REPO_FACTS_MAX } from "./application/repo-facts.ts";
export { createCliOneShot } from "./application/enhance-cli.ts";
export { registerPromptsRoutes };
