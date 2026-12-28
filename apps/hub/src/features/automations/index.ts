/**
 * EPIC-P112 T112.22 — öffentliche Tür von automations (D4).
 */
import type { ActionDefinition } from "@ancientvoid/contracts";
import type { LoopSpec } from "@ancientvoid/contracts";
import type { AutomationsIo, DarkFactory, SessionManager } from "./application/ports.ts";
import type { AutomationService } from "./application/service.ts";
import { createNodeAutomationsIo } from "./infrastructure/node-io.ts";
import { createHubAutomationService } from "./application/hub-service.ts";
import type { HubSwarm } from "./application/ports.ts";

export function defaultAutomationsIo(): AutomationsIo {
  return createNodeAutomationsIo();
}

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
  actions: ActionDefinition[];
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeAutomationsIo()`. */
  io: AutomationsIo;
}

/** D4: genau ein Parameter. */
export function createAutomationsFeature(deps: AutomationsDeps): AutomationService {
  return createHubAutomationService({
    swarm: deps.swarm,
    darkFactory: deps.darkFactory,
    loops: deps.loops,
    dataDir: deps.dataDir,
    hostId: deps.hostId,
    sessions: deps.sessions,
    projectRoots: deps.projectRoots,
    log: deps.log,
    actions: deps.actions,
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
export { createHubAutomationService } from "./application/hub-service.ts";
export { mapLaunchFailure } from "./domain/launch-failure.ts";
export type { HubSwarm, ExternalJobsClock } from "./application/ports.ts";
export { ExternalJobsService } from "./application/external-jobs.ts";
