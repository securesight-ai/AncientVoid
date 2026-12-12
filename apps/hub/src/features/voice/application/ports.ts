/**
 * EPIC-P112 T112.34: Hafen für STT-Datei-/Prozess-I/O —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

export interface VoiceExecOpts {
  timeoutMs?: number;
}

export interface VoiceIo {
  tmpdir(): string;
  mkdtemp(prefix: string): Promise<string>;
  writeFile(path: string, data: Buffer): Promise<void>;
  readFile(path: string): Promise<Buffer>;
  readFileUtf8(path: string): Promise<string>;
  rm(path: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void>;
  execFile(file: string, args: readonly string[], opts?: VoiceExecOpts): Promise<{ stdout: Buffer; stderr: Buffer }>;
  /** `~/…` → Homedir, dann absolut auflösen (stt.streaming.apiKeyFile). */
  resolveHomePath(path: string): string;
}
