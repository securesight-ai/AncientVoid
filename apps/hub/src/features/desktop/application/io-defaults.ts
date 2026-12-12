/**
 * EPIC-P112 T112.43a: Defaults für DesktopIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { DesktopIo } from "./ports.ts";

let defaults: DesktopIo | null = null;

export function setDesktopIoDefaults(next: DesktopIo): void {
  defaults = next;
}

export function desktopIo(): DesktopIo {
  if (!defaults) {
    throw new Error("desktop io defaults unset — import features/desktop/index.ts first");
  }
  return defaults;
}
