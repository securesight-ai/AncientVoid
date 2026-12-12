/**
 * EPIC-P112 T112.31 — öffentliche Tür von prompts (D4).
 * PromptsIo-Defaults (node:* hinter Ports); Enhance/Kontext ohne presentation-I/O.
 */
import { setPromptsIoDefaults } from "./application/io-defaults.ts";
import type { PromptsIo } from "./application/ports.ts";
import { createNodePromptsIo } from "./infrastructure/node-io.ts";
import { registerPromptsRoutes } from "./presentation/prompts.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultPromptsIo(): PromptsIo {
  return createNodePromptsIo();
}

setPromptsIoDefaults(defaultPromptsIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface PromptsFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodePromptsIo()`. */
  io: PromptsIo;
}

/** D4: genau ein Parameter — setzt IO-Defaults für Enhancer/Kontext/Feedback. */
export function createPromptsFeature(deps: PromptsFeatureDeps): { io: PromptsIo } {
  setPromptsIoDefaults(deps.io);
  return { io: deps.io };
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
export { registerPromptsRoutes };
