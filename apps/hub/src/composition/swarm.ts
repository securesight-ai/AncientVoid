/**
 * EPIC-P112 T112.41 — Composition verdrahtet die swarm-Tür (D4).
 * Die Feature-Dateien kennen nur ihre Ports; node:* liegt hinter SwarmIo.
 */
import type { SwarmSessionsPort } from "../features/swarm/application/ports.ts";
import {
  createSwarmFeature,
  defaultSwarmIo,
  type HubSwarm,
  type SwarmIo,
} from "../features/swarm/index.ts";

export function wireSwarm(deps: {
  sessions: SwarmSessionsPort;
  dataDir: string;
  /** Tests können den Port überschreiben; Production: defaultSwarmIo(). */
  io?: SwarmIo;
}): HubSwarm {
  return createSwarmFeature({
    sessions: deps.sessions,
    dataDir: deps.dataDir,
    io: deps.io ?? defaultSwarmIo(),
  });
}
