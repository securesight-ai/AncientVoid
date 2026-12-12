/**
 * EPIC-P112 T112.27: Defaults für PlayerIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit PlayerBridge laden die Tür.
 */
import type { PlayerIo } from "./ports.ts";

let defaults: PlayerIo | null = null;

export function setPlayerIoDefaults(next: PlayerIo): void {
  defaults = next;
}

export function playerIo(): PlayerIo {
  if (!defaults) {
    throw new Error("player io defaults unset — import features/player/index.ts first");
  }
  return defaults;
}
