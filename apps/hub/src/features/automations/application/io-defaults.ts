/**
 * EPIC-P112 T112.22: Defaults für AutomationsIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit `new AutomationStore()` laden die Tür.
 */
import type { AutomationsIo } from "./ports.ts";

let defaults: AutomationsIo | null = null;

export function setAutomationsIoDefaults(next: AutomationsIo): void {
  defaults = next;
}

export function automationsIo(): AutomationsIo {
  if (!defaults) {
    throw new Error("automations io defaults unset — import features/automations/index.ts first");
  }
  return defaults;
}
