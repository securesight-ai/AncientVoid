/**
 * EPIC-P112 T112.36: Defaults für SystemIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:fs/child_process; Tests laden die Tür.
 */
import type { SystemIo } from "./ports.ts";

let defaults: SystemIo | null = null;

export function setSystemIoDefaults(next: SystemIo): void {
  defaults = next;
}

export function systemIo(): SystemIo {
  if (!defaults) {
    throw new Error("system io defaults unset — import features/system/index.ts first");
  }
  return defaults;
}
