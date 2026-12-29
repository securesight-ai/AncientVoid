import type { ProjectMemoryView } from "@ancientvoid/contracts";

/** Port: der eine Lesezugriff des Hubs (EPIC-P132 T132.3). */
export interface ProjectMemoryClient {
  read(project: string): Promise<ProjectMemoryView>;
}

/** Port: was dieses Gerät sich merkt — zuletzt angesehen je Projekt und ob die Zeile aus ist. Kein Hub-Zustand (K7). */
export interface ProjectMemoryStore {
  seen(project: string): string | null;
  markSeen(project: string, at: string): void;
  off(): boolean;
  setOff(off: boolean): void;
}
