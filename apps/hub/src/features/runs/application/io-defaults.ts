/**
 * EPIC-P112 T112.35: Defaults für RunsIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { RunsIo } from "./ports.ts";

let defaults: RunsIo | null = null;

export function setRunsIoDefaults(next: RunsIo): void {
  defaults = next;
}

export function runsIo(): RunsIo {
  if (!defaults) {
    throw new Error("runs io defaults unset — import features/runs/index.ts first");
  }
  return defaults;
}
