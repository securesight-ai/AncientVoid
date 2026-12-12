/**
 * EPIC-P112 T112.28: Defaults für ScanIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { ScanIo } from "./ports.ts";

let defaults: ScanIo | null = null;

export function setScanIoDefaults(next: ScanIo): void {
  defaults = next;
}

/** Für application-Module ohne explizites `io` (Muster media/player). */
export function scanIo(): ScanIo {
  if (!defaults) {
    throw new Error("scan io defaults unset — import features/scan/index.ts first");
  }
  return defaults;
}
