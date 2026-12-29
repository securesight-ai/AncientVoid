/** EPIC-P132 — HTTP des Projektgedächtnisses; den Pfad trägt der Vertrag (T132.3). */
import { projectMemoryPath, type ProjectMemoryView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ProjectMemoryClient } from "../application/ports.ts";

export function createProjectMemoryHttpClient({ api }: Http): ProjectMemoryClient {
  return { read: (project) => api<ProjectMemoryView>(`${projectMemoryPath}?project=${encodeURIComponent(project)}`) };
}
