/**
 * EPIC-P112 T112.42: Hafen für Entire-CLI und Arbeitsordner —
 * application kennt nur diesen Griff; infrastructure bindet node:*.
 */

/** Optionen für execFile hinter EntireIo (CLI + git). */
export interface EntireExecOpts {
  cwd?: string;
  timeout?: number;
  killSignal?: NodeJS.Signals;
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
}

export interface EntireIo {
  existsSync(path: string): boolean;
  mkdirSync(path: string, opts?: { recursive?: boolean; mode?: number }): void;
  /**
   * One-shot execFile; schließt stdin nach dem Start (CLI darf nicht auf Eingabe warten).
   * Fehler behalten Node-Form (`code`, `killed`, `stderr`, `message`).
   */
  execFile(file: string, args: readonly string[], opts?: EntireExecOpts): Promise<{ stdout: string; stderr: string }>;
}
