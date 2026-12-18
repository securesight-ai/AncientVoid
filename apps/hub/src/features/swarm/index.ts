/**
 * EPIC-P112 T112.41 — öffentliche Tür von swarm (D4).
 */
import type { SwarmIo, SwarmSessionsPort } from "./application/ports.ts";
import { createNodeSwarmIo } from "./infrastructure/node-io.ts";
import { createHubSwarm, type HubSwarm } from "./presentation/index.ts";

export function defaultSwarmIo(): SwarmIo {
  return createNodeSwarmIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface SwarmFeatureDeps {
  sessions: SwarmSessionsPort;
  dataDir: string;
  /** Datei-/Crypto-I/O — infrastructure liefert `createNodeSwarmIo()`. */
  io: SwarmIo;
}

/** D4: genau ein Parameter. */
export function createSwarmFeature(deps: SwarmFeatureDeps): HubSwarm {
  return createHubSwarm({ sessions: deps.sessions, dataDir: deps.dataDir, io: deps.io });
}

export type { SwarmIo } from "./application/ports.ts";
export { createHubSwarm, type HubSwarm } from "./presentation/index.ts";
