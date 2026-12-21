/**
 * EPIC-P112 T112.31 — Composition verdrahtet die prompts-Tür (D4).
 * I/O hinter PromptsIo; Production: defaultPromptsIo().
 */
import {
  createPromptsFeature,
  defaultPromptsIo,
  type PromptsIo,
} from "../features/prompts/index.ts";

export interface WirePromptsInput {
  /** Tests können den Port überschreiben; Production: defaultPromptsIo(). */
  io?: PromptsIo;
}

export function wirePrompts(input: WirePromptsInput = {}): { io: PromptsIo; env: NodeJS.ProcessEnv } {
  return createPromptsFeature({ io: input.io ?? defaultPromptsIo(), env: process.env });
}
