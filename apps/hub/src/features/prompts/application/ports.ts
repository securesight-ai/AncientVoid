/**
 * EPIC-P112 T112.31: Hafen für Prompt-Enhancer-Dateien und CLI-One-Shots —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

/** Dirent ohne node:fs — application sieht nur diese Form. */
interface PromptsDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

/** Lesender Dateigriff (repo-facts Kopfbytes). */
interface PromptsReadHandle {
  stat(): Promise<{ isFile(): boolean; size: number }>;
  read(buffer: Uint8Array, offset?: number, length?: number, position?: number): Promise<{ bytesRead: number }>;
  close(): Promise<void>;
}

/** Optionen für CLI-One-Shots hinter PromptsIo.execFile. */
export interface PromptsExecOpts {
  cwd?: string;
  timeoutMs?: number;
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
  /**
   * `undefined` = stdin-Pipe offen lassen (claude).
   * `"ignore"` = stdin ignorieren (codex).
   * string = schreiben und schließen ("" = nur schließen; dsh bekommt den Prompt).
   */
  stdin?: "ignore" | string;
}

export interface PromptsIo {
  readFileUtf8(path: string): Promise<string>;
  appendFileUtf8(path: string, data: string): Promise<void>;
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  readdir(path: string): Promise<PromptsDirent[]>;
  realpath(path: string): Promise<string>;
  openRead(path: string): Promise<PromptsReadHandle>;
  /** `~/…` → Homedir, dann Datei lesen (pi envFiles). */
  readHomeFileUtf8(path: string): Promise<string>;
  execFile(file: string, args: readonly string[], opts?: PromptsExecOpts): Promise<{ stdout: string; stderr: string }>;
}
