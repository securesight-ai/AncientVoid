/**
 * EPIC-P112 T112.23: Defaults für SearchIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit `new SessionTextIndex()` laden die Tür.
 */
import type { SearchIo } from "./ports.ts";

let defaults: SearchIo | null = null;

export function setSearchIoDefaults(next: SearchIo): void {
  defaults = next;
}

export function searchIo(): SearchIo {
  if (!defaults) {
    throw new Error("search io defaults unset — import features/search/index.ts first");
  }
  return defaults;
}
