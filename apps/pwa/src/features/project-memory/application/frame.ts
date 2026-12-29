/** EPIC-P132 — injizierte Ports für das Projektgedächtnis (je App-Instanz, kein Modulzustand). */
import type { ProjectMemoryClient, ProjectMemoryStore } from "./ports.ts";

export type ProjectMemoryFrame = {
  api: ProjectMemoryClient;
  store: ProjectMemoryStore;
};
