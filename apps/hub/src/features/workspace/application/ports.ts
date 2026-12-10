/**
 * EPIC-P106 T106.41 — Häfen der Workspace-Fläche.
 * SettingsStore der Composition erfüllt MainSyncKV strukturell;
 * HubDatabase / EventStore erfüllen WorkspaceDb / WorkspaceBlobStore.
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
