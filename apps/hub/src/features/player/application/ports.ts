/**
 * EPIC-P112 T112.27: Hafen für Paste-JSONL, cliamp-Spawn und den cliamp-Transport —
 * application kennt nur diese Griffe; infrastructure bindet node:*.
 */

export interface PlayerProcessResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface PlayerIo {
  readFileUtf8(path: string): Promise<string>;
  appendFile(path: string, data: string): Promise<void>;
  runProcess(
    file: string,
    args: readonly string[],
    opts?: { stdin?: string; timeoutMs?: number },
  ): Promise<PlayerProcessResult>;
  streamProcess(
    file: string,
    args: readonly string[],
    onLine: (line: string) => void,
    signal: AbortSignal,
  ): Promise<void>;
  /**
   * BUG-0429 (Issue #1551): startet ein langlaufendes Programm, auf dessen Ende der Hub nicht wartet —
   * `--daemon` ist der Daemon selbst. `onExit` meldet das Ende genau einmal, solange der Hub läuft
   * (`null`: nicht gestartet). stdio bleibt ohne Rohr zum Hub, und der Prozess hält den Hub nicht offen.
   * BUG-0438 (Issue #1595): `ausgabe` ist der letzte Rest von stderr — was der Prozess beim Ende sagte
   * („cliamp is already running“); leer, wenn er schwieg.
   */
  startProcess(file: string, args: readonly string[], onExit: (code: number | null, ausgabe: string) => void): void;
}

/**
 * Der cliamp-Transport — die Außenwelt der Brücke (EPIC-P104, ADR-0147): im Test eine Attrappe,
 * im Leben der Prozess (infrastructure/transport), bei Protokoll 3 mit Mundart dazwischen
 * (application/dialekt, BUG-0437). Die Brücke spricht hier die Namen von cliamp 2.4.1.
 */
export interface CliampTransport {
  /** Einmaliger Aufruf, antwortet mit parsbarem json (remote state|capabilities|call). */
  json(args: string[], opts?: { timeoutMs?: number; stdin?: string }): Promise<unknown>;
  /** Einmaliger Aufruf, dessen Erfolg am Exit-Code hängt und dessen Stdtext Text ist (open, --daemon, device list). */
  ok(args: string[], opts?: { timeoutMs?: number }): Promise<void>;
  /** Einmaliger Aufruf, der Text auf stdout liefert und am Exit-Code hängt (device list — der remote-call-Zweig ist ein Setter, kein List). */
  text(args: string[], opts?: { timeoutMs?: number }): Promise<string>;
  /** Longlaufender Ndjson-Strom; löst aus, wenn das Kind endet (Supervisor-Pfad). */
  stream(args: string[], onLine: (line: string) => void, signal: AbortSignal): Promise<void>;
  /**
   * BUG-0429 (Issue #1551): startet `--daemon` als langlaufenden Prozess. `--daemon` ist der Daemon
   * selbst („run headless, serving IPC") und beendet sich nicht — `ok()` wartete auf seinen Exit und
   * erschlug ihn nach der Frist. `onExit` meldet das Ende (`null`: nicht gestartet) und — seit BUG-0438 —
   * was der Start auf stderr sagte.
   */
  startDaemon(onExit: (code: number | null, ausgabe: string) => void): void;
}
