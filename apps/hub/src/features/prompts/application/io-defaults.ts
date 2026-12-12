/**
 * EPIC-P112 T112.31: Defaults für PromptsIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { PromptsIo } from "./ports.ts";

let defaults: PromptsIo | null = null;

export function setPromptsIoDefaults(next: PromptsIo): void {
  defaults = next;
}

export function promptsIo(): PromptsIo {
  if (!defaults) {
    throw new Error("prompts io defaults unset — import features/prompts/index.ts first");
  }
  return defaults;
}
