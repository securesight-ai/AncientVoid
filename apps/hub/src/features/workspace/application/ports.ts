/**
 * EPIC-P106 T106.41 — Häfen der Workspace-Fläche.
 * SettingsStore der Composition erfüllt MainSyncKV strukturell;
 * HubDatabase / EventStore erfüllen WorkspaceDb / WorkspaceBlobStore.
 * EPIC-P112 T112.21: node:* / fetch hinter WorkspaceIo (infrastructure).
 */
import type { BlobRef, WorkspaceEventKind } from "@ancientvoid/contracts";

/** Minimaler KV-Zugriff, wie ihn SettingsStore auf der config-Tabelle bereitstellt. */
export interface MainSyncKV {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

/** Ein ausgeführter Schreibsatz — nur die geänderte Zeilenzahl interessiert. */
interface PreparedRun {
  readonly changes: number | bigint;
}

interface WorkspaceStatement {
  run(...params: unknown[]): PreparedRun;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — von der Composition mit HubDatabase erfüllt. */
export interface WorkspaceDb {
  prepare(sql: string): WorkspaceStatement;
}

/** Blob-Ablage für Setup-/Service-Logs (K5) — EventStore.writeBlob erfüllt das. */
export interface WorkspaceBlobStore {
  writeBlob(sessionId: string, data: string | Uint8Array): Promise<BlobRef>;
}

/** Ereignis-Rückruf der Workspace-Runtime/Services. */
export type WorkspaceEmit = (kind: WorkspaceEventKind, payload: Record<string, unknown>) => Promise<void>;

/** Optionen für execFile hinter dem WorkspaceIo-Port. */
interface WorkspaceExecOpts {
  cwd?: string;
  timeout?: number;
  maxBuffer?: number;
  killSignal?: NodeJS.Signals;
  env?: NodeJS.ProcessEnv;
}

/** Log-/Datei-Griff ohne node:fs FileHandle in application. */
export interface WorkspaceFileHandle {
  readonly fd: number;
  close(): Promise<void>;
  stat(): Promise<{ size: number }>;
  read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
}

/** Detached-Spawn-Ergebnis (ServiceSupervisor). */
interface WorkspaceSpawned {
  readonly pid: number | undefined;
  unref(): void;
}

/**
 * Hafen für Git/FS/Crypto/Net/HTTP — application kennt nur diesen Griff;
 * infrastructure bindet node:* und HTTP (P112 T112.21).
 */
export interface WorkspaceIo {
  execFile(file: string, args: readonly string[], opts?: WorkspaceExecOpts): Promise<{ stdout: string; stderr: string }>;
  spawnDetached(
    file: string,
    args: readonly string[],
    opts: {
      cwd: string;
      env: NodeJS.ProcessEnv;
      stdoutFd: number | "ignore";
      stderrFd: number | "ignore";
      shell?: boolean;
    },
  ): WorkspaceSpawned;
  /** git spawn für Projekt-Anlegen (presentation ohne child_process). */
  spawnGit(args: readonly string[], cwd: string): Promise<{ code: number; stderr: string }>;
  realpath(path: string): Promise<string>;
  lstat(path: string): Promise<{ size: number; isFile(): boolean; isSymbolicLink(): boolean }>;
  stat(path: string): Promise<{ size: number }>;
  mkdir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  copyFile(src: string, dest: string): Promise<void>;
  readFile(path: string): Promise<Buffer>;
  readFileUtf8(path: string): Promise<string>;
  openAppend(path: string): Promise<WorkspaceFileHandle | null>;
  openRead(path: string): Promise<WorkspaceFileHandle | null>;
  sha256Hex(content: string): string;
  randomUUID(): string;
  allocateLoopbackPort(): Promise<number | null>;
  isLoopbackFree(port: number): Promise<boolean>;
  /** HTTP-Status für Readiness-Probes — Name absichtlich nicht `fetch` (N6). */
  httpGet(url: string, init?: { signal?: AbortSignal }): Promise<{ status: number }>;
}
