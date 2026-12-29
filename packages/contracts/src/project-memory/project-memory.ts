/**
 * EPIC-P132 (ADR-0187): was ein Projekt gelernt hat, gelesen aus seinen Lernorten beim Aufruf. Der Hub speichert nichts davon.
 * Zeiten: bei eingecheckten Dateien der letzte Commit, sonst die Änderungszeit der Datei.
 */
export const projectMemoryPath = "/api/projects/memory";

export interface ProjectMemoryPlace {
  /** Relativ zum Projekt, wenn der Ort im Repo liegt; sonst absolut im verwalteten Bereich. */
  path: string;
  inRepo: boolean;
}

export interface ProjectMemoryExperiment {
  id: string;
  title: string;
  status: string;
  at: string | null;
  attempts: number;
  /** Versuche mit ausgefülltem Ergebnis und Beleg. */
  checked: number;
}

export interface ProjectMemoryDecision {
  id: string;
  title: string;
  status: string;
  at: string | null;
}

export type ProjectMemoryGap =
  | { kind: "attempt_without_result"; ref: string }
  | { kind: "open_without_attempt"; ref: string }
  | { kind: "index_stale" }
  | { kind: "status_stale" }
  | { kind: "no_status" };

export interface ProjectMemoryView {
  project: string;
  readAt: string;
  status: ProjectMemoryPlace & { at: string | null; text: string | null; truncated: boolean };
  experiments: ProjectMemoryPlace & { items: ProjectMemoryExperiment[] };
  decisions: ProjectMemoryPlace & { items: ProjectMemoryDecision[] };
  skills: { names: string[] };
  counts: { decisions: number; checked: number };
  /** Jüngste Akte oder Entscheidung; die Zeile auf der Projektkarte vergleicht sie mit „zuletzt angesehen“. */
  newestAt: string | null;
  gaps: ProjectMemoryGap[];
}
