/**
 * EPIC-P112 T112.43: Defaults für DiagnosticsIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { DiagnosticsIo } from "./ports.ts";

let defaults: DiagnosticsIo | null = null;

export function setDiagnosticsIoDefaults(next: DiagnosticsIo): void {
  defaults = next;
}

export function diagnosticsIo(): DiagnosticsIo {
  if (!defaults) {
    throw new Error("diagnostics io defaults unset — import features/diagnostics/index.ts first");
  }
  return defaults;
}
