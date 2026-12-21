/**
 * EPIC-P112 T112.27: Hafen für Paste-JSONL und cliamp-Spawn —
 * application kennt nur diesen Griff; infrastructure bindet node:*.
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
   * (`null`: nicht gestartet). stdio bleibt unverbunden, und der Prozess hält den Hub nicht offen.
   */
  startProcess(file: string, args: readonly string[], onExit: (code: number | null) => void): void;
}
