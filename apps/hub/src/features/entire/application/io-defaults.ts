/**
 * EPIC-P112 T112.42: Defaults für EntireIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { EntireIo } from "./ports.ts";

let defaults: EntireIo | null = null;

export function setEntireIoDefaults(next: EntireIo): void {
  defaults = next;
}

export function entireIo(): EntireIo {
  if (!defaults) {
    throw new Error("entire io defaults unset — import features/entire/index.ts first");
  }
  return defaults;
}
