import type { SwarmCoordinator } from "./coordinator.ts";
import type { SwarmStore } from "./store.ts";

/** Laufzeit des Swarm-Features: Store, Koordinator und die Bereitschaft nach Wiederherstellung. */
export interface HubSwarm {
  store: SwarmStore;
  coordinator: SwarmCoordinator;
  ready: Promise<void>;
}
