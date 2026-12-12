/**
 * EPIC-P112 T112.23 — öffentliche Tür von search (D4).
 * SearchIo-Defaults (node:* hinter Ports).
 */
import { setSearchIoDefaults } from "./application/io-defaults.ts";
import type { SearchDb, SearchIo } from "./application/ports.ts";
import { SessionTextIndex } from "./application/session-text-index.ts";
import { createNodeSearchIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Klassen ohne explizite Ports gebaut werden. */
export function defaultSearchIo(): SearchIo {
  return createNodeSearchIo();
}

setSearchIoDefaults(defaultSearchIo());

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
  setSearchIoDefaults(deps.io);
  return { index: new SessionTextIndex(deps.db, deps.dataDir, { io: deps.io }) };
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
