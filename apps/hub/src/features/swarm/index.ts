/**
 * EPIC-P112 T112.41 — öffentliche Tür von swarm (D4).
 */
import type { HubSwarm } from "./application/api.ts";
import { SwarmCoordinator } from "./application/coordinator.ts";
import type { SwarmIo, SwarmSessionsPort } from "./application/ports.ts";
import { SwarmStore } from "./application/store.ts";
import { createNodeSwarmIo } from "./infrastructure/node-io.ts";
import { createSwarmSessionPort } from "./infrastructure/swarm-session-port.ts";

export function defaultSwarmIo(): SwarmIo {
  return createNodeSwarmIo();
}

/** P40/P41 teilen einen Ausführungseigentümer (ADR-0065); Run→Team→Swarm (ADR-0077/0123). */
export function createHubSwarm(deps: { sessions: SwarmSessionsPort; dataDir?: string; io: SwarmIo }): HubSwarm {
  const store = new SwarmStore(deps.dataDir ?? ".", deps.io);
  const coordinator = new SwarmCoordinator(store, createSwarmSessionPort(deps), { pollMs: 2000, io: deps.io });
  const ready = store.init().then(() => coordinator.recover()).then(() => coordinator.startLoop());
  return { store, coordinator, ready };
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

export type { HubSwarm, SwarmIo };
