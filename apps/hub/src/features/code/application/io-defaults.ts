/**
 * EPIC-P112 T112.29: Defaults für CodeIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { CodeIo } from "./ports.ts";

let defaults: CodeIo | null = null;

export function setCodeIoDefaults(next: CodeIo): void {
  defaults = next;
}

export function codeIo(): CodeIo {
  if (!defaults) {
    throw new Error("code io defaults unset — import features/code/index.ts first");
  }
  return defaults;
}
