import { isProjectPathAllowed } from "./application/project-roots.ts";
import { fileMeta, mimeOf, resolveFile } from "./infrastructure/explorer.ts";
import { languageOf } from "./infrastructure/file.ts";

/**
 * EPIC-P106 T106.57: die Code-Fläche (Suche, Blättern, Dateien, Formate, Feedback).
 * Öffentliche API der Fläche — andere Flächen reden über ihre eigenen Ports mit ihr,
 * nur der Composition Root bindet sie direkt (`composition/code.ts`).
 */
export { searchCode, definitionPattern, SYMBOL_NAME, MAX_MATCHES, type CodeSearchOptions } from "./infrastructure/search.ts";
export { readCodeFile, readCodeFileAt, containedFile, workspaceIdentity, languageOf } from "./infrastructure/file.ts";
export { ActionRunner, BUILTIN_ACTIONS, desktopEnv, detectedActions, type ActionRunnerDeps } from "./infrastructure/actions.ts";
export { listTree, fileMeta, readRange, resolveFile, mimeOf, revisionOf, compareEntries, type TreeOptions, type RangeResult, type ResolvedFile } from "./infrastructure/explorer.ts";
export { lineAtOffset, offsetOfLine, findInFile, type FindResult } from "./infrastructure/explorer.ts";
export { listZip, officeSections, type ArchiveListing, type ArchiveEntry, type OfficeText, type OfficeSection } from "./infrastructure/formats.ts";
export { spreadsheetSheets, columnIndex, type SheetGrid } from "./infrastructure/spreadsheet.ts";
export { resolveFeedbackItems, composeFileFeedback, FEEDBACK_MAX_ITEMS, FEEDBACK_NOTE_MAX_CHARS, type FeedbackItemInput, type ResolvedFeedbackItem } from "./infrastructure/feedback.ts";

/**
 * Genau ein Pflicht-Parameter (P101 D4): die Fläche braucht aus der Hub-Welt nur die
 * erlaubten Projektwurzeln. Sie bindet ihren eigenen Pfad-Schutz (AC-P1.5-5) daran —
 * die Routen reichen sie aus dem `RouteContext` durch.
 */
export interface CodePorts {
  projectRoots: readonly string[];
}

/** Die Dateifunktionen, die andere Flächen in ihren eigenen Ports spiegeln. */
export interface CodeApi {
  resolveFile: typeof resolveFile;
  fileMeta: typeof fileMeta;
  mimeOf: typeof mimeOf;
  languageOf: typeof languageOf;
  /** Pfad liegt in einer erlaubten Projektwurzel (oder Wurzeln sind unkonfiguriert). */
  isProjectAllowed(projectPath: string): Promise<boolean>;
}

export function createCodeFeature(ports: CodePorts): CodeApi {
  return {
    resolveFile,
    fileMeta,
    mimeOf,
    languageOf,
    isProjectAllowed: (projectPath) => isProjectPathAllowed(projectPath, ports.projectRoots),
  };
}
