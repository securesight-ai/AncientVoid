/**
 * EPIC-P112 T112.23 — öffentliche Tür von search (D4).
 * I/O kommt als Parameter (node:* hinter Ports).
 */
import { createSqliteTranscriptStore } from "./infrastructure/sqlite-transcript-store.ts";
import type { SearchDb, SearchIo } from "./application/ports.ts";
import { SessionTextIndex } from "./application/session-text-index.ts";
import { createNodeSearchIo } from "./infrastructure/node-io.ts";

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
export { isQmdAvailable, removeIndex } from "./presentation/search.ts";
