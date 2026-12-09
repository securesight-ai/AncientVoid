// Bindung des Swarm-Features (ADR-0146 Regel 4): die Verdrahtung liegt im
// Composition Root, die Feature-Dateien kennen nur ihre Ports.
import type { SwarmSessionsPort } from "../features/swarm/application/ports.ts";
import { createHubSwarm, type HubSwarm } from "../features/swarm/presentation/index.ts";

export function wireSwarm(deps: { sessions: SwarmSessionsPort; dataDir: string }): HubSwarm {
  return createHubSwarm({ sessions: deps.sessions, dataDir: deps.dataDir });
}
