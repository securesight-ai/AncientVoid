/**
 * EPIC-P112 T112.22 — öffentliche Tür von automations (D4).
 * AutomationsIo-Defaults (node:* hinter Ports).
 */
import type { LoopSpec } from "@ancientvoid/contracts";
import { setAutomationsIoDefaults } from "./application/io-defaults.ts";
import type { AutomationsIo, DarkFactory, SessionManager } from "./application/ports.ts";
import type { AutomationService } from "./application/service.ts";
import { createNodeAutomationsIo } from "./infrastructure/node-io.ts";
import { createHubAutomationService } from "./presentation/automations-service.ts";
import type { HubSwarm } from "./presentation/hub-swarm.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Klassen ohne explizite Ports gebaut werden. */
export function defaultAutomationsIo(): AutomationsIo {
  return createNodeAutomationsIo();
}

setAutomationsIoDefaults(defaultAutomationsIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface AutomationsDeps {
  swarm: HubSwarm;
  darkFactory: DarkFactory;
  loops: { sessionTitle(spec: LoopSpec, project: string): Promise<string | undefined> };
  dataDir: string;
  hostId: string;
  sessions: SessionManager;
  projectRoots: string[];
  log: (line: string) => void;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeAutomationsIo()`. */
  io: AutomationsIo;
}

/** D4: genau ein Parameter. */
export function createAutomationsFeature(deps: AutomationsDeps): AutomationService {
  setAutomationsIoDefaults(deps.io);
  return createHubAutomationService({
    swarm: deps.swarm,
    darkFactory: deps.darkFactory,
    loops: deps.loops,
    dataDir: deps.dataDir,
    hostId: deps.hostId,
    sessions: deps.sessions,
    projectRoots: deps.projectRoots,
    log: deps.log,
    io: deps.io,
  });
}

export type { AutomationsIo, DarkFactory, SessionManager } from "./application/ports.ts";
export type { AutomationLauncher, AutomationPrechecker } from "./application/service.ts";
export type { PrecheckResult, DispatchResult } from "./application/scheduler.ts";
export { AutomationStore, CLAIM_HISTORY_KEEP } from "./application/store.ts";
export { AutomationsScheduler } from "./application/scheduler.ts";
export { AutomationService } from "./application/service.ts";
export { nextOccurrences } from "./application/schedule.ts";
export { createHubAutomationService, mapLaunchFailure } from "./presentation/automations-service.ts";
