/**
 * EPIC-P112 T112.22 — Composition verdrahtet die Automations-Tür (D4).
 */
import type { ActionDefinition, LoopSpec } from "@ancientvoid/contracts";
import {
  createAutomationsFeature,
  defaultAutomationsIo,
  type AutomationService,
  type AutomationsIo,
  type DarkFactory,
  type SessionManager,
} from "../features/automations/index.ts";
import type { ExternalJobsClock, HubSwarm } from "../features/automations/index.ts";

export interface AutomationsWiring {
  swarm: HubSwarm;
  darkFactory: DarkFactory;
  loops: { sessionTitle(spec: LoopSpec, project: string): Promise<string | undefined> };
  dataDir: string;
  hostId: string;
  sessions: SessionManager;
  projectRoots: string[];
  log: (line: string) => void;
  actions: ActionDefinition[];
  /** Tests können den Port überschreiben; Production: defaultAutomationsIo(). */
  io?: AutomationsIo;
}

export function wireAutomations(deps: AutomationsWiring): AutomationService {
  return createAutomationsFeature({
    swarm: deps.swarm,
    darkFactory: deps.darkFactory,
    loops: deps.loops,
    dataDir: deps.dataDir,
    hostId: deps.hostId,
    sessions: deps.sessions,
    projectRoots: deps.projectRoots,
    log: deps.log,
    actions: deps.actions,
    io: deps.io ?? defaultAutomationsIo(),
  });
}

/** Wanduhr für den TTL-Cache der externen Jobs. */
export const externalJobsClock: ExternalJobsClock = { now: () => new Date() };
