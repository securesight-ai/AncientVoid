/** Port-Typen für swarm (T112.85) — kein shared/api-Import. */
import type { Swarm, SwarmStart } from "@ancientvoid/contracts";
import type { SwarmDisplayInput } from "../domain/status.ts";

/** Adapter-Felder, die die Swarm-UI braucht. */
export interface SwarmAdapterInfo {
  capabilities?: { features: { modelChoice: "start" | "none" } };
  id: string;
}

/** Projekt-Felder für das Start-Formular. */
export interface SwarmProject {
  path: string;
  name: string;
}

export interface SwarmSnapshot {
  at: string;
  list: Swarm[];
}

/** Port: Hub-HTTP für Swarms (host-fähig). */
export interface SwarmClient {
  swarmsScope: string;
  swarmList(): Promise<Swarm[]>;
  swarmStart(input: SwarmStart): Promise<Swarm>;
  swarmAnswer(id: string, gateId: string, label: string): Promise<Swarm>;
  swarmCancel(id: string, reason: string): Promise<Swarm>;
  swarmArchive(id: string, archived: boolean): Promise<Swarm>;
  swarmDelete(id: string): Promise<void>;
  skills(project: string): Promise<{ items: { kind: string; name: string }[] }>;
  adapterModels(id: string): Promise<{ models: { id: string }[] | null; customIds?: string[]; catalogError?: string }>;
  adapters(): Promise<SwarmAdapterInfo[]>;
  projects(): Promise<{ projects: SwarmProject[] }>;
}

/** Port: Host-Routing ohne shared/api. */
export interface SwarmApiPort {
  forHost(hostId?: string | null): SwarmClient;
}

/** Der Anzeigezustand, auf den die Swarm-Status gehoben werden — die Regel besitzt session. */
type SwarmDisplayState = "working" | "approval" | "question" | "done" | "error" | "quiet";

/** Port: Anzeigezustand ohne Feature→session-Import; app/ bindet den Eigentümer. */
export interface SwarmDisplay {
  state(input: SwarmDisplayInput): SwarmDisplayState;
  label(input: SwarmDisplayInput): string;
}

/** Port: K10-Offlinekopie (localStorage hinter infrastructure). */
export interface SwarmCachePort {
  key(scope: string): Promise<string>;
  read(key: string): SwarmSnapshot | null;
  write(key: string, snapshot: SwarmSnapshot): void;
}

/** Port: Session-Hash ohne Feature→app-Import. */
export interface SwarmShell {
  sessionHash(sessionId: string, hostId?: string | null): string;
}
