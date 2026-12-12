/**
 * EPIC-P112 T112.32: Hafen für Terminal-Datei-/Prozess-I/O und UUID —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

/** Lesbarer Pipe-Kanal (stdout/stderr oder fd3-Marker). */
export interface TerminalPipe {
  on(event: "data", cb: (buf: Buffer) => void): void;
  once(event: "data" | "error" | "close", cb: (...args: unknown[]) => void): void;
  destroy(): void;
}

/** Kindprozess hinter spawnPiped — ohne node:child_process-Typen in presentation. */
export interface TerminalChild {
  readonly pid: number | undefined;
  readonly exitCode: number | null;
  readonly killed: boolean;
  readonly stdin: { readonly writable: boolean; write(data: string): boolean | undefined };
  readonly stdout: TerminalPipe;
  readonly stderr: TerminalPipe;
  /** Index 3 = optionaler Marker-Kanal (`script`-PTY-Init). */
  readonly stdio: ReadonlyArray<TerminalPipe | null | undefined>;
  on(event: "error", cb: (err: Error) => void): void;
  on(event: "close", cb: (code: number | null) => void): void;
  kill(signal?: string): boolean;
}

export interface TerminalSpawnPipedOpts {
  env?: NodeJS.ProcessEnv;
  /** Zusätzlicher fd3-Pipe-Kanal (lokales `script`-PTY). */
  extraPipe?: boolean;
}

export interface TerminalIo {
  /** `accessSync(path, X_OK)` — true wenn ausführbar. */
  isExecutable(path: string): boolean;
  readFileUtf8Sync(path: string): string;
  readFileUtf8(path: string): Promise<string>;
  readlink(path: string): Promise<string>;
  /** Shell/ssh mit stdin/stdout/stderr-Pipes (optional fd3). */
  spawnPiped(command: string, args: readonly string[], opts?: TerminalSpawnPipedOpts): TerminalChild;
  /** One-Shot (stty): Exit 0 → true; Fehler/Timeout → false, nie werfend. */
  run(command: string, args: readonly string[], opts?: { timeoutMs?: number }): Promise<boolean>;
  randomUUID(): string;
}
