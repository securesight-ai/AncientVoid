import { z } from "zod";
import { FABRIC_SCHEMA_VERSION, FabricId } from "./common.ts";

/**
 * EPIC-P96 T96.4 / ADR-0143: Projekt-/Factory-/Task-Phasen, Lease und Outbox.
 * Statuswerte nach Konzept §13; Persistenz und Reconciler leben im Core.
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Projektzustandsautomat (Konzept Abb. 13). */
export const FabricProjectPhase = z.enum([
  "admitted",
  "planning",
  "executing",
  "integrating",
  "verifying",
  "promoting",
  "completed",
  "shadowed",
  "blocked",
  "failed",
  "cancelled",
  "budget_exhausted",
]);
export type FabricProjectPhase = z.infer<typeof FabricProjectPhase>;

export const FabricFactoryStatus = z.enum([
  "planned",
  "ready",
  "running",
  "verifying",
  "delivered",
  "accepted",
  "blocked",
  "failed",
  "cancelled",
]);
export type FabricFactoryStatus = z.infer<typeof FabricFactoryStatus>;

export const FabricTaskStatus = z.enum([
  "pending",
  "ready",
  "leased",
  "running",
  "verifying",
  "succeeded",
  "failed",
  "cancelled",
  "stale",
]);
export type FabricTaskStatus = z.infer<typeof FabricTaskStatus>;

/**
 * Worker-Lease mit Fencing-Token (AC-P96-7 / PM96-5).
 * Verspätete Ergebnisse mit altem Token werden verworfen.
 */
export const FabricLease = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    taskId: FabricId,
    holderId: z.string().min(1).max(120),
    fencingToken: z.number().int().positive(),
    acquiredAt: IsoUtc,
    expiresAt: IsoUtc,
    revokedAt: IsoUtc.nullable().default(null),
  })
  .strict();
export type FabricLease = z.infer<typeof FabricLease>;

export const FabricOutboxKind = z.enum([
  "task.dispatch",
  "lease.recover",
  "project.cancel",
  "external.reconcile",
  /** T96.8: CAS-Promotion in die Merge-Queue (idempotent). */
  "integration.promote",
  /** T96.8: Abschlussbericht geschrieben. */
  "integration.report",
  /** T96.9: Shadow-Abschluss (nie Merge). */
  "shadow.finalize",
  /** T96.10a: Deduplizierter Recovery-Dispatch. */
  "recovery.dispatch",
  /** T96.10a: Einmalige Benachrichtigung je neuer Fingerprint-Art. */
  "fingerprint.notify",
  /** T96.10b: Lernsatz an skills:curate (kein Policy-Write). */
  "learning.emit",
  /** T96.13b: Session-Capture / Checkpoint-Emission (Factory-Harness). */
  "capture.emit",
  /** T96.13b: Qualifizierter Harness am Hub-Manifest registriert. */
  "harness.qualify",
]);
export type FabricOutboxKind = z.infer<typeof FabricOutboxKind>;

/**
 * Transactional Outbox: Eintrag entsteht mit dem Zustandswechsel.
 * `idempotencyKey` verhindert Doppelwirkung nach Restart.
 */
export const FabricOutboxEntry = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    idempotencyKey: z.string().min(1).max(200),
    kind: FabricOutboxKind,
    /** K5: kurze Felder, keine großen Payloads. */
    payload: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
    createdAt: IsoUtc,
    dispatchedAt: IsoUtc.nullable().default(null),
    completedAt: IsoUtc.nullable().default(null),
  })
  .strict();
export type FabricOutboxEntry = z.infer<typeof FabricOutboxEntry>;
