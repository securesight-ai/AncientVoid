import type { SwarmCoordinator, SwarmStore } from "@ancientvoid/core";

/** ADR-0146 T101.27: lokale Port-Form statt Import aus features/swarm. */
export interface HubSwarm {
  store: SwarmStore;
  coordinator: SwarmCoordinator;
  ready: Promise<void>;
}
