/**
 * EPIC-P112 T112.39: Defaults für DiscoveryIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { DiscoveryIo } from "./ports.ts";

let defaults: DiscoveryIo | null = null;

export function setDiscoveryIoDefaults(next: DiscoveryIo): void {
  defaults = next;
}

export function discoveryIo(): DiscoveryIo {
  if (!defaults) {
    throw new Error("discovery io defaults unset — import features/discovery/index.ts first");
  }
  return defaults;
}
