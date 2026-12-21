import type { CaptureStatus, MergeQueueEntry, SyncStatus } from "@ancientvoid/contracts";
import type { AdmissionSnapshot } from "../domain/admission.ts";
import type { FabricEvidenceRef } from "../domain/evidence-index.ts";
import type { MetricEvent } from "../domain/metrics.ts";
import type { FabricProjectRecord } from "../domain/project-runtime.ts";

/**
 * EPIC-P106 T106.54: Häfen der Fabric-Fläche (Schnittplan).
 * Composition verdrahtet die Implementierungen in T106.55; bis dahin greifen
 * legacy.ts und Tests die Infrastruktur-Klassen direkt.
 */

/** JSON-Journal + Snapshot unter `<dataDir>/fabric` (K7). */
export interface FabricStore {
  readonly root: string;
  load(projectId: string): FabricProjectRecord | null;
  listProjectIds(): string[];
  put(record: FabricProjectRecord): void;
  reopen(): FabricStore;
}

/** K7 (T96.16): Steuerzustand je Projekt, der einen Hub-Neustart überleben muss. */
export interface FabricControlState {
  admission: AdmissionSnapshot | null;
  mergeQueue: MergeQueueEntry[];
  evidence: FabricEvidenceRef[];
  /** T96.14: Digest des Anlege-Auftrags — gleicher Idempotency-Key + anderer Auftrag ⇒ 409. */
  intentDigest: string | null;
  /** T96.14 S5: Dispatch-Schlüssel (Outbox-Key) → gestartete Session; heilt einen Absturz zwischen Start und Vermerk. */
  dispatches: Record<string, { sessionId: string; at: string; taskId: string; fencingToken: number; grantId: string; leaseId: string; settledAt?: string }>;
  capture: { captureStatus: CaptureStatus; syncStatus: SyncStatus; note?: string | null } | null;
}

export interface FabricControlStore {
  readonly root: string;
  load(projectId: string): FabricControlState;
  update(projectId: string, patch: Partial<FabricControlState>, at: string): void;
  /** T96.14 S6m: Messereignis anhängen (eigene Datei, append-only — bläht den Snapshot nicht auf). */
  appendMetric(projectId: string, event: MetricEvent): void;
  metrics(projectId: string): MetricEvent[];
  reopen(): FabricControlStore;
}

/**
 * T96.14 S2: was das Anlegen vom Hub braucht — Not-Aus, Allowlist, Basis-SHA aus dem Repo.
 * Gebunden in `composition/fabric.ts` an `darkFactory` (Config `darkFactory.enabled`/`projects`).
 */
type FabricTargetResolution =
  | { ok: true; repo: string; baseSha: string }
  | { ok: false; code: "project_not_allowed" | "base_unresolved"; reason: string };

export interface FabricCreateGate {
  /** Frisch gelesen (Not-Aus ohne Neustart). */
  enabled(): boolean;
  policyRef(): string;
  /** T96.14 S4: Takt des Ticks (aus `darkFactory.triggerPollSeconds`). */
  tickSeconds(): number;
  resolveTarget(project: string, targetRef: string): Promise<FabricTargetResolution>;
}

/**
 * Entire-Verknüpfung aus Sicht der Observability (Typen analog contracts).
 * `FabricEntireAdapter` erfüllt das strukturell.
 */
export interface FabricEntire {
  readonly adapterStatus: "ready" | "unavailable" | "deferred";
}

/** Fingerprint-Digests (SHA-256 über kanonisches JSON). */
export interface FabricHash {
  digest(value: unknown): `sha256:${string}`;
}

/** Uhr für ISO-8601-UTC-Zeitstempel. */
export interface FabricClock {
  now(): string;
}

/** Strukturiertes Log ohne Hub-Logger-Import. */
export interface FabricLog {
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}
