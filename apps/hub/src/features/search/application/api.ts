import type { ProjectDocs, QmdIndex } from "./ports.ts";
import type { SearchResult } from "../domain/search-result.ts";

/** EPIC-P112 T112.141 — API der Projektsuche (qmd + lokale Dokumente); die Routen rufen nur noch diese. */
export interface ProjectSearch {
  qmd: QmdIndex;
  docs: ProjectDocs;
  searchLocal(projectPath: string, query: string, limit?: number, excludeRelDirs?: readonly string[]): Promise<SearchResult[]>;
}

export type { PeerGetJson, PeerLike, ProjectDoc, ProjectDocs, ProjectFile, QmdIndex } from "./ports.ts";
export type { SearchResult } from "../domain/search-result.ts";
