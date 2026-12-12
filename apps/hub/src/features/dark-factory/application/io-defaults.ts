/**
 * EPIC-P112 T112.24: Defaults für DarkFactoryIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit `new DarkLedger()` laden die Tür.
 */
import type { DarkFactoryIo } from "./ports.ts";

let defaults: DarkFactoryIo | null = null;

export function setDarkFactoryIoDefaults(next: DarkFactoryIo): void {
  defaults = next;
}

export function darkFactoryIo(): DarkFactoryIo {
  if (!defaults) {
    throw new Error("dark-factory io defaults unset — import features/dark-factory/index.ts first");
  }
  return defaults;
}
