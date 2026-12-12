// ADR-0146 (Regel 7): Spiegel der Plattform-Form — das Feature importiert nicht nach `core`,
// die Komposition reicht die echte Implementierung durch dieselbe Form ins Feature.
// EPIC-P112 T112.23: node:fs/crypto/child_process hinter SearchIo (infrastructure).

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface SearchDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  exec(sql: string): void;
}

/** Dirent ohne node:fs — application/presentation sehen nur diese Form. */
export interface SearchDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

/** Datei-Metadaten ohne node:fs Stats. */
interface SearchFileStat {
  isFile(): boolean;
  size: number;
  mtimeMs: number;
}

/** Lesender Dateigriff — offset-basiert, damit JSONL-Schwänze fortgeschrieben werden. */
interface SearchReadHandle {
  stat(): Promise<SearchFileStat>;
  read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
  close(): Promise<void>;
}

/**
 * Hafen für JSONL/Blobs/Discovery/qmd — application und presentation kennen nur diesen Griff;
 * infrastructure bindet node:* (P112 T112.23).
 */
export interface SearchIo {
  readdir(path: string): Promise<SearchDirent[]>;
  readFileUtf8(path: string): Promise<string>;
  /** null wenn die Datei fehlt oder nicht lesbar ist. */
  stat(path: string): Promise<SearchFileStat | null>;
  /**
   * Existenzprüfung für Pfadanker (project-policy).
   * `missing` = ENOENT/ENOTDIR/ENAMETOOLONG; `fatal` = anderer Fehler.
   */
  probePath(path: string): Promise<"exists" | "missing" | "fatal">;
  realpath(path: string): Promise<string>;
  openRead(path: string): Promise<SearchReadHandle>;
  byteLength(text: string): number;
  sha256Hex(content: string): string;
  execFile(
    file: string,
    args: readonly string[],
    options?: { cwd?: string; maxBuffer?: number },
  ): Promise<{ stdout: string; stderr: string }>;
}
