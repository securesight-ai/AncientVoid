/**
 * EPIC-P112 T112.41: Defaults für SwarmIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { SwarmIo } from "./ports.ts";

let defaults: SwarmIo | null = null;

export function setSwarmIoDefaults(next: SwarmIo): void {
  defaults = next;
}

export function swarmIo(): SwarmIo {
  if (!defaults) {
    throw new Error("swarm io defaults unset — import features/swarm/index.ts first");
  }
  return defaults;
}
