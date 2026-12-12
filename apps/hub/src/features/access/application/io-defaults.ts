/**
 * EPIC-P112 T112.40: Defaults für AccessIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür oder übergeben home.
 */
import type { AccessIo } from "./ports.ts";

let defaults: AccessIo | null = null;

export function setAccessIoDefaults(next: AccessIo): void {
  defaults = next;
}

export function accessIo(): AccessIo {
  if (!defaults) {
    throw new Error("access io defaults unset — import features/access/index.ts first");
  }
  return defaults;
}
