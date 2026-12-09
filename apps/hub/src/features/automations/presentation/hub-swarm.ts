import type { Swarm, SwarmStart } from "@ancientvoid/contracts";

// ADR-0146 T101.27: lokale Port-Form statt Import aus features/swarm (Regel 7: Strukturkopie der gebrauchten Fläche).
interface SwarmStorePort {
  get(id: string): Swarm | undefined;
}

interface SwarmCoordinatorPort {
  start(input: SwarmStart, actor: string): Promise<Swarm>;
}

export interface HubSwarm {
  store: SwarmStorePort;
  coordinator: SwarmCoordinatorPort;
  ready: Promise<void>;
}
