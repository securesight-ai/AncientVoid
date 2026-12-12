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
}
