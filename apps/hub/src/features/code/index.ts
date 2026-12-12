/**
 * EPIC-P106 T106.57: die Code-Fläche (Suche, Blättern, Dateien, Formate, Feedback).
 * Öffentliche API der Fläche — andere Flächen reden über ihre eigenen Ports mit ihr,
 * nur der Composition Root bindet sie direkt (`composition/code.ts`).
 * EPIC-P112 T112.29: CodeIo-Defaults (node:* hinter Ports).
 */
import { setCodeIoDefaults } from "./application/io-defaults.ts";
import { isProjectPathAllowed } from "./application/project-roots.ts";
import type { CodeIo } from "./application/ports.ts";
import { saveWorkspaceText } from "./infrastructure/edit-text.ts";
import { fileMeta, mimeOf, resolveFile } from "./infrastructure/explorer.ts";
import { languageOf } from "./infrastructure/file.ts";
import { createNodeCodeIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultCodeIo(): CodeIo {
  return createNodeCodeIo();
}

setCodeIoDefaults(defaultCodeIo());

export { searchCode, definitionPattern } from "./infrastructure/search.ts";
export { readCodeFile, readCodeFileAt, containedFile, workspaceIdentity, languageOf } from "./infrastructure/file.ts";
export { ActionRunner, BUILTIN_ACTIONS, desktopEnv, detectedActions } from "./infrastructure/actions.ts";
export { listTree, fileMeta, readRange, resolveFile, mimeOf } from "./infrastructure/explorer.ts";
export { lineAtOffset, offsetOfLine, findInFile } from "./infrastructure/explorer.ts";
export { listZip, officeSections } from "./infrastructure/formats.ts";
export { spreadsheetSheets, columnIndex } from "./infrastructure/spreadsheet.ts";
export { resolveFeedbackItems, composeFileFeedback, FEEDBACK_MAX_ITEMS, FEEDBACK_NOTE_MAX_CHARS } from "./infrastructure/feedback.ts";

/**
 * Genau ein Pflicht-Parameter (P101 D4): die Fläche braucht aus der Hub-Welt nur die
 * erlaubten Projektwurzeln und den Datei-Port. Sie bindet ihren eigenen Pfad-Schutz
 * (AC-P1.5-5) daran — die Routen reichen sie aus dem `RouteContext` durch.
 */
export interface CodePorts {
  projectRoots: readonly string[];
  /** Datei-I/O — infrastructure liefert `createNodeCodeIo()`. */
  io: CodeIo;
}

/** Die Dateifunktionen, die andere Flächen in ihren eigenen Ports spiegeln. */
export interface CodeApi {
  resolveFile: typeof resolveFile;
  fileMeta: typeof fileMeta;
  mimeOf: typeof mimeOf;
  languageOf: typeof languageOf;
  saveWorkspaceText: typeof saveWorkspaceText;
  canonicalPath(path: string): Promise<string>;
  /** Pfad liegt in einer erlaubten Projektwurzel (oder Wurzeln sind unkonfiguriert). */
  isProjectAllowed(projectPath: string): Promise<boolean>;
}

export function createCodeFeature(ports: CodePorts): CodeApi {
  setCodeIoDefaults(ports.io);
  return {
    resolveFile,
    fileMeta,
    mimeOf,
    languageOf,
    saveWorkspaceText,
    canonicalPath: (path) => ports.io.realpath(path).catch(() => path),
    isProjectAllowed: (projectPath) => isProjectPathAllowed(projectPath, ports.projectRoots, ports.io),
  };
}

export type { CodeIo } from "./application/ports.ts";
