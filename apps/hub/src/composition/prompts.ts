/**
 * EPIC-P112 T112.31 — Composition verdrahtet die prompts-Tür (D4).
 * I/O hinter PromptsIo; Production: defaultPromptsIo().
 */
import {
  createPromptsFeature,
  defaultPromptsIo,
  type PromptsFeatureDeps,
  type PromptsIo,
} from "../features/prompts/index.ts";

export interface WirePromptsInput {
  /** Tests können den Port überschreiben; Production: defaultPromptsIo(). */
  io?: PromptsIo;
  /** Netzfunktion des lokalen Modells; Production bindet die globale `fetch`. */
  fetch?: typeof fetch;
}

export function wirePrompts(input: WirePromptsInput = {}): PromptsFeatureDeps {
  return createPromptsFeature({ io: input.io ?? defaultPromptsIo(), env: process.env, fetch: input.fetch ?? fetch });
}
