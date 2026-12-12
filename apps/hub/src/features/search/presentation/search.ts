/**
 * EPIC-P112 T112.23 — stabile Importfläche für Projektsuche (qmd + lokal).
 * I/O liegt hinter SearchIo; Implementierung in qmd-search / project-docs.
 */
export {
  collectionNameFor,
  ensureIndexed,
  indexStatus,
  isQmdAvailable,
  relativeDataDir,
  removeIndex,
  searchProject,
} from "./qmd-search.ts";

export {
  listProjectDocs,
  queryTerms,
  readProjectFile,
  searchProjectLocal,
} from "./project-docs.ts";
