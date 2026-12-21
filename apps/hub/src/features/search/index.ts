/**
 * EPIC-P112 T112.23 — öffentliche Tür von search (D4).
 * I/O kommt als Parameter (node:* hinter Ports).
 */
import { createSqliteTranscriptStore } from "./infrastructure/sqlite-transcript-store.ts";
import type { SearchDb, SearchIo } from "./application/ports.ts";
import { SessionTextIndex } from "./application/session-text-index.ts";
import { createNodeSearchIo } from "./infrastructure/node-io.ts";
import { createQmdIndex } from "./infrastructure/qmd-search.ts";
import { createProjectDocs } from "./infrastructure/project-docs.ts";
import { searchProjectLocal } from "./application/project-docs-search.ts";
import type { ProjectSearch } from "./application/api.ts";

/** Node-Implementierung des I/O-Ports; die Composition reicht sie durch. */
export function defaultSearchIo(): SearchIo {
  return createNodeSearchIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface SearchDeps {
  db: SearchDb;
  dataDir: string;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeSearchIo()`. */
  io: SearchIo;
}

export interface SearchFeature {
  index: SessionTextIndex;
}

/** D4: genau ein Parameter. */
export function createSearchFeature(deps: SearchDeps): SearchFeature {
  return { index: new SessionTextIndex(createSqliteTranscriptStore(deps.db), deps.dataDir, { io: deps.io }) };
}

/** Verdrahtet die Projektsuche (qmd + lokale Dokumente) an ein I/O. */
export function createProjectSearch(io: SearchIo): ProjectSearch {
  const docs = createProjectDocs(io);
  return {
    qmd: createQmdIndex(io),
    docs,
    searchLocal: (projectPath, query, limit, excludeRelDirs) => searchProjectLocal(projectPath, query, limit, excludeRelDirs, docs),
  };
}

export type {
  PeerGetJson,
  PeerLike,
  ProjectDoc,
  ProjectDocs,
  ProjectFile,
  ProjectSearch,
  QmdIndex,
  SearchResult,
} from "./application/api.ts";
export { relativeDataDir } from "./application/relative-data-dir.ts";
export { searchPeers } from "./application/hub-fanout.ts";
export { isQmdAvailable, removeIndex } from "./infrastructure/qmd-search.ts";
export type { SearchDb, SearchIo } from "./application/ports.ts";
export {
  SessionTextIndex,
  buildFtsQuery,
  editDistance,
  eventText,
  isSubsequence,
  rankCandidates,
  scanSnippet,
} from "./application/session-text-index.ts";
