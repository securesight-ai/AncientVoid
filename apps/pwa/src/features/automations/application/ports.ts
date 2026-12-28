/** Port-Typen für automations (T112.90) — kein shared/api-Import. */
import type {
  ActionDefinition,
  AutomationDefinition,
  AutomationHistoryEntry,
  AutomationInfo,
  AutomationPreview,
  AutomationSchedule,
  ExternalJobsResponse,
  Swarm,
  SwarmStart,
} from "@ancientvoid/contracts";

export interface AutomationSnapshot {
  at: string;
  list: AutomationInfo[];
  histories: { id: string; at: string; entries: AutomationHistoryEntry[] }[];
  /** EPIC-P73 (ADR-0094): externe Auto-Jobs — mit eigenem Zeitstempel, weil
   * ihr Frischversuch unabhängig von der Automationen-Liste fehlschlagen
   * kann (K10: ein Cache beweist niemals aktuellen Erfolg). */
  external?: ExternalJobsResponse;
}

export interface AutomationProject {
  path: string;
}

export interface AutomationsClient {
  automationsScope: string;
  automations(): Promise<AutomationInfo[]>;
  /** Folgetermine eines ungespeicherten Zeitplans, vom Scheduler des Ausführungsrechners gerechnet. */
  automationPreview(schedule: AutomationSchedule): Promise<AutomationPreview>;
  automationActions(project: string): Promise<{ actions: ActionDefinition[] }>;
  automationCreate(definition: AutomationDefinition, promptText?: string): Promise<unknown>;
  automationDelete(id: string): Promise<unknown>;
  automationUpdate(id: string, definition: AutomationDefinition, promptText?: string): Promise<unknown>;
  automationHistory(id: string): Promise<AutomationHistoryEntry[]>;
  automationResolve(id: string, claimKey: string, note: string): Promise<unknown>;
  automationRunNow(id: string, generation: number): Promise<AutomationHistoryEntry>;
  automationSetEnabled(id: string, enabled: boolean, generation: number): Promise<unknown>;
  automationTemplate(id: string): Promise<SwarmStart>;
  externalJobs(): Promise<ExternalJobsResponse>;
  fleetHello(): Promise<{ hostId: string }>;
  createSession(body: { adapter: string; project: string; prompt: string }): Promise<{ id: string; hostId?: string }>;
  adapters(): Promise<{ id: string }[]>;
  projects(): Promise<{ projects: AutomationProject[] }>;
  swarmList(): Promise<Swarm[]>;
}

/** Port: Ausführungsrechner wählen (null = dieser Hub). */
export interface AutomationsApiPort {
  forHost(hostId: string | null): AutomationsClient;
}

/** Port: K10-Offlinekopie; der Schlüssel bindet Geltungsbereich und Gerätetoken. */
export interface AutomationCachePort {
  key(scope: string): Promise<string>;
  read(key: string): AutomationSnapshot | null;
  write(key: string, snapshot: AutomationSnapshot): void;
}

export interface AutomationHost {
  hostId: string;
  label?: string | null;
  state: string;
  self?: boolean;
}

export interface AutomationsShell {
  getHubStatus(): { hosts: readonly AutomationHost[] };
  subscribeHubStatus(fn: () => void): () => void;
  sessionHash(sessionId: string, hostId?: string | null): string;
  remoteHost(hostId: string | null | undefined): string | null;
}
