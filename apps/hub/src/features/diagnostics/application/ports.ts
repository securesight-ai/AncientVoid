/**
 * EPIC-P106 T106.43 — die Häfen des Features `diagnostics` (ADR-0135, EPIC-P101 §3.9).
 *
 * `code` wohnt noch in `packages/core`; das Feature importiert dort aber nichts, sondern erklärt
 * die zwei Blicke, die es braucht. Sobald `code` selbst umzieht, ändert sich nur die Composition.
 * Die Datenbank gehört ebenfalls der Composition (Weg B1, T74.6/ADR-0019).
 * EPIC-P112 T112.43: Datei-/Prozess-I/O hinter DiagnosticsIo (kein node:fs/child_process in application).
 */
/** Eine aufgelöste Datei im Projekt — nur was das Verfahren vor prüft, steht im Hafen. */
interface ResolvedFileHit {
  readonly rel: string;
  readonly real: string;
  readonly size: number;
  readonly revision: string;
}

/** Der Blick auf Code-Dateien: Sprache einer Datei, Datei im Projekt auflösen. */
export interface CodeProbePort {
  languageOf(path: string): string;
  resolveFile(root: string, path: string): Promise<ResolvedFileHit | null>;
}

/** Optionen für execFile hinter DiagnosticsIo (python3 / projekteigenes tsc). */
export interface DiagnosticsExecOpts {
  cwd?: string;
  timeout?: number;
  maxBuffer?: number;
  env?: NodeJS.ProcessEnv;
  /** Text für die Standardeingabe. */
  input?: string;
}

/**
 * Hafen für Lesen, Existenz und Prozessstart — application kennt nur diesen Griff;
 * infrastructure bindet node:child_process, node:fs/promises und node:util.
 */
export interface DiagnosticsIo {
  readFileUtf8(path: string): Promise<string>;
  realpath(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  /** Pfad einer leeren JSON-Konfiguration: hält prettier davon ab, die des Projekts zu laden. */
  readonly emptyConfig: string;
  /**
   * One-shot execFile. Fehler behalten Node-Form (`stdout`, `killed`, `signal`, `message`).
   */
  execFile(file: string, args: readonly string[], opts?: DiagnosticsExecOpts): Promise<{ stdout: string; stderr: string }>;
}

/** Ein ausgeführter Schreibsatz — nur die geänderte Zeilenzahl interessiert. */
interface PreparedRun {
  readonly changes: number | bigint;
}

/** Der prepared-Satz, den `diagnostics` für Projekt-Freigaben braucht. */
interface TrustStatement {
  run(...params: unknown[]): PreparedRun;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — von der Composition mit `HubDatabase` erfüllt. */
export interface TrustDb {
  prepare(sql: string): TrustStatement;
}
