import type { LoopDarkOutcome, NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";

// ADR-0146 (Regel 7): Spiegel der Plattform-Formen — das Feature importiert nicht nach `core`,
// die Komposition reicht die echten Implementierungen durch dieselben Formen ins Feature.
// EPIC-P112 T112.22: node:fs/crypto/child_process hinter AutomationsIo (infrastructure).

/** Der SessionManager der Plattform in Hafen-Form: nur die Fläche, die Automationen gebrauchen. */
export interface SessionManager {
  create(spec: unknown, actor?: string, options?: { allowSecrets?: boolean }): Promise<SessionRecord>;
  get(sessionId: string): SessionRecord | undefined;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
}

/** Die Absage-Codes des Dark-Ledgers in Hafen-Form (Strukturkopie — die Werte sind eingefroren). */
export type DarkRefusalCode = "off" | "limit" | "duplicate" | "state";

/** Die Dark Factory der Plattform in Hafen-Form: nur die Fläche, die Automationen gebrauchen. */
export interface DarkFactory {
  allowsProject(project: string): boolean;
  preflight(project: string, target: string): { ok: true } | { ok: false; code: DarkRefusalCode; reason: string };
  refusalFor(sessionId: string): { code: DarkRefusalCode; reason: string } | null;
  outcome(sessionId: string): LoopDarkOutcome | "open" | null;
}

/** Datei-Metadaten für Action-Discovery — ohne node:fs Stats. */
interface AutomationsFileStat {
  isFile(): boolean;
  mode: number;
}

/**
 * Hafen für Journal/Blobs/Discovery/Spawn — application und presentation kennen nur diesen Griff;
 * infrastructure bindet node:* (P112 T112.22).
 */
export interface AutomationsIo {
  existsSync(path: string): boolean;
  mkdirSync(path: string, opts?: { recursive?: boolean; mode?: number }): void;
  readFileSyncUtf8(path: string): string;
  writeFileSync(path: string, data: string, opts?: { mode?: number; flush?: boolean }): void;
  appendFileSync(path: string, data: string, opts?: { mode?: number; flush?: boolean }): void;
  truncateSync(path: string, len: number): void;
  renameSync(from: string, to: string): void;
  byteLength(text: string): number;
  readFileUtf8(path: string): Promise<string>;
  readdir(path: string): Promise<string[]>;
  /** null wenn die Datei fehlt oder nicht lesbar ist. */
  stat(path: string): Promise<AutomationsFileStat | null>;
  /**
   * Existenzprüfung für Pfadanker (project-policy).
   * `missing` = ENOENT/ENOTDIR/ENAMETOOLONG; `fatal` = anderer Fehler.
   */
  probePath(path: string): Promise<"exists" | "missing" | "fatal">;
  realpath(path: string): Promise<string>;
  sha256Hex(content: string): string;
  randomUUID(): string;
  runArgv(
    argv: readonly string[],
    cwd: string,
    deadlineMs: number,
    signal: AbortSignal,
  ): Promise<number | "timeout" | "spawn_error">;
}
