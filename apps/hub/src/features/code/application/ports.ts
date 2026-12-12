/**
 * EPIC-P112 T112.29: Datei-I/O hinter CodeIo —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

/**
 * Hafen für Pfadanker (project-roots) und Raw-Streams —
 * application und presentation kennen nur diesen Griff.
 */
export interface CodeIo {
  /**
   * Existenzprüfung für Pfadanker (project-roots).
   * `missing` = ENOENT/ENOTDIR/ENAMETOOLONG; `fatal` = anderer Fehler.
   */
  probePath(path: string): Promise<"exists" | "missing" | "fatal">;
  realpath(path: string): Promise<string>;
  /** Byte-Bereich einer Datei als Strom (Raw-Download, Range). */
  openByteRange(path: string, start: number, end: number): { readonly readable: NodeJS.ReadableStream };
}
