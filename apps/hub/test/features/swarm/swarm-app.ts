/** Lädt die Feature-Tür (SwarmIo-Defaults), bevor Store/Koordinator laufen. */
import "../../../src/features/swarm/index.ts";
export { SwarmStore } from "../../../src/features/swarm/application/store.ts";
export { SwarmCoordinator, parsePlan, type SwarmSessionPort } from "../../../src/features/swarm/application/coordinator.ts";
