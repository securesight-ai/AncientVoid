/** Port-Typen für search (T112.89) — kein shared/api-Import. */
import type { TranscriptRole, UnifiedSearchResponse } from "@ancientvoid/contracts";
import type { ProjectDoc } from "../domain/docs.ts";

export interface ProjectFile {
  path: string;
  content: string;
  lineCount: number;
}

export interface SearchInput {
  q: string;
  /** Projekt der Dokuchecke. */
  project?: string;
  /** Grenze der Sitzungsseite — unabhängig von der Dokuchecke. */
  sessionProject?: string;
  /** Doku über alle Projekte des Hubs; zusammen mit `project` widersprüchlich — die Hub-Route ignoriert dann `project`. */
  allProjects?: boolean;
  /** Auch die gekoppelten Hub-Rechner durchsuchen (Cross-Hub). */
  hubs?: boolean;
  scope?: "all" | "docs" | "sessions";
  roles?: TranscriptRole[];
  limit?: number;
  offset?: number;
}

export interface SearchClient {
  searchAll(input: SearchInput): Promise<UnifiedSearchResponse>;
  searchDocs(project: string): Promise<{ docs: ProjectDoc[] }>;
  searchFile(project: string, path: string): Promise<ProjectFile>;
}

/** Port: Host der Sitzung (null = dieser Hub). */
export interface SearchApiPort {
  forHost(hostId: string | null): SearchClient;
}

export interface SearchShell {
  sessionHash(sessionId: string): string;
}
