/**
 * Nähte des runs-Features (EPIC-P106 T106.47). Die Composition erfüllt sie mit dem
 * Hub-Datenbankgriff; das Feature kennt weder `HubDatabase` noch `EventStore`.
 * EPIC-P112 T112.35: Datei-/Prozess-I/O hinter RunsIo. Seit T112.142 kennt application diesen
 * Griff, presentation gar keinen.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";

interface RunsStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — von der Composition mit `HubDatabase` erfüllt. */
export interface RunsDb {
  prepare(sql: string): RunsStatement;
}

/** Ereignis-Ablage, aus der die fertige Auswertung eines Laufs gelesen wird. */
export interface RunsEventLog {
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
}

/** Exklusiv geöffnete Log-Datei (wx) — fd für Kind-stdio, ohne node:fs im Use Case. */
export interface RunsLogHandle {
  readonly fd: number;
  close(): Promise<void>;
}

/** Kindprozess hinter spawnNode — ohne node:child_process-Typen im Use Case. */
export interface RunsChild {
  readonly connected: boolean;
  disconnect(): void;
  once(event: "error", cb: (error: Error) => void): void;
  once(event: "close", cb: (code: number | null) => void): void;
}

export interface RunsSpawnNodeOpts {
  /** stdout/stderr → Log-fd, plus IPC. */
  stdio: readonly ["ignore", number, number, "ipc"];
  env: NodeJS.ProcessEnv;
}

/** Uhr des Eval-Launchers — kein `Date` im Use Case (Vorlage sessions/domain/clock.ts). */
export interface Clock {
  nowMs(): number;
  nowIso(): string;
}

/** Zufall für Serienamen — kein `node:crypto` in application. */
export interface Ids {
  newId(): string;
}

/** Fehlerkanal des Launchers: der Runner startet nicht, das Journal lässt sich nicht nachtragen. */
export type RunsLog = (message: string, error: unknown) => void;

/**
 * Hafen für Eval-Presets, Journale und den Messlauf-Runner —
 * application kennt nur diesen Griff; infrastructure bindet node:*.
 */
export interface RunsIo {
  join(...parts: string[]): string;
  /** Absolute path to scripts/messlauf-eval.mjs */
  evaluationRunnerPath(): string;
  readFileUtf8(path: string): Promise<string>;
  readdir(path: string): Promise<string[]>;
  mkdir(path: string, opts?: { recursive?: boolean; mode?: number }): Promise<void>;
  appendFile(path: string, data: string, opts?: { mode?: number; flush?: boolean }): Promise<void>;
  /** Exclusive create (wx); caller closes after spawn wiring. */
  openExclusive(path: string, mode?: number): Promise<RunsLogHandle>;
  /** `process.execPath` + args with IPC and shared log fds. */
  spawnNode(args: readonly string[], opts: RunsSpawnNodeOpts): RunsChild;
}
