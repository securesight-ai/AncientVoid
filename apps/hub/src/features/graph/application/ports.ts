/**
 * EPIC-P106 T106.75 / T106.71-Nachzug: Häfen der graph-Fläche.
 * Die zentrale Pfadprüfung gehört `workspace` (Wurzel-Erlaubnis) und kommt
 * durch die Composition — kein Kern-Import (Regel 3).
 * Datei-/Prozess-I/O (node:*) liegt hinter `GraphIo` in infrastructure —
 * application darf laut Schichttafel kein `node:*` (Vorbild forge #883).
 */

export interface ProjectPathGuard {
  (projectPath: string, roots: readonly string[]): Promise<boolean>;
}

/** Verzeichnis-Eintrag, den der Walk braucht — ohne `node:fs` Dirent. */
interface GraphDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

/**
 * Hafen für Scan und Diagnose: git-ls-files, Directory-Walk, Dateilesen.
 * Die Anwendungsschicht orchestriert; infrastructure bindet `node:*`.
 */
export interface GraphIo {
  execFile(
    file: string,
    args: readonly string[],
    opts: { maxBuffer: number; timeout: number },
  ): Promise<{ stdout: string }>;
  readFile(absPath: string): Promise<string>;
  readdir(absPath: string): Promise<readonly GraphDirent[]>;
  statSize(absPath: string): Promise<number>;
  /** Kanonischer Pfad für Trust-Schlüssel (P112 T112.20: presentation ohne node:fs). */
  realpath(absPath: string): Promise<string>;
}
