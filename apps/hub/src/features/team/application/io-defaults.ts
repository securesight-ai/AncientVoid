/**
 * EPIC-P112 T112.26: Defaults für TeamIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { TeamIo } from "./ports.ts";

let defaults: TeamIo | null = null;

export function setTeamIoDefaults(next: TeamIo): void {
  defaults = next;
}

export function teamIo(): TeamIo {
  if (!defaults) {
    throw new Error("team io defaults unset — import features/team/index.ts first");
  }
  return defaults;
}
