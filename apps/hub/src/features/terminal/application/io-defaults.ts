/**
 * EPIC-P112 T112.32: Defaults für TerminalIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { TerminalIo } from "./ports.ts";

let defaults: TerminalIo | null = null;

export function setTerminalIoDefaults(next: TerminalIo): void {
  defaults = next;
}

export function terminalIo(): TerminalIo {
  if (!defaults) {
    throw new Error("terminal io defaults unset — import features/terminal/index.ts first");
  }
  return defaults;
}
