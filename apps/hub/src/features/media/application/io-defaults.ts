/**
 * EPIC-P112 T112.25: Defaults für MediaIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit `new MediaJobs()` laden die Tür.
 */
import type { MediaIo } from "./ports.ts";

let defaults: MediaIo | null = null;

export function setMediaIoDefaults(next: MediaIo): void {
  defaults = next;
}

export function mediaIo(): MediaIo {
  if (!defaults) {
    throw new Error("media io defaults unset — import features/media/index.ts first");
  }
  return defaults;
}
