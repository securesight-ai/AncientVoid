import { createHubAutomationService } from "../features/automations/presentation/automations-service.ts";
import type { AutomationService } from "../features/automations/application/service.ts";
import type { HubSwarm } from "../features/automations/presentation/hub-swarm.ts";
import type { DarkFactory, SessionManager } from "../features/automations/application/ports.ts";
import type { LoopSpec } from "@ancientvoid/contracts";

// EPIC-P106 T106.30 (Regel 4): die Bindung des Automations-Features liegt im Kompositionswurzel;
// die Hafen-Formen (ADR-0146 Regel 7) reichen die echten Implementierungen von sessions, dark
// und loops durch dieselben Formen ins Feature.

export interface AutomationsWiring {
  swarm: HubSwarm;
  darkFactory: DarkFactory;
  loops: { sessionTitle(spec: LoopSpec, project: string): Promise<string | undefined> };
  dataDir: string;
  hostId: string;
  sessions: SessionManager;
  projectRoots: string[];
  log: (line: string) => void;
}

export function wireAutomations(deps: AutomationsWiring): AutomationService {
  return createHubAutomationService(deps);
}
