import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  FabricProvenanceProfile,
  FabricSyncPolicy,
  GitSha,
} from "./common.ts";
import { EntireCapability } from "./entire-adapter.ts";
import { CaptureStatus, SyncStatus } from "./provenance.ts";

/**
 * EPIC-P96 T96.13b / ADR-0143: Factory-/Harness-Hooks.
 * Session-Capture, Checkpoint-Zuordnung, Egress-Sperre und qualifizierte
 * Adapter am Hub-Manifest (AC-P96-12/13, PM96-9 / Q24/Q25).
 * Schema-Owner `@ancientvoid/contracts`; Factory emittiert, Hub validiert.
 */

/** Kandidaten-Harnesses, die der Broker überhaupt proben darf. */
export const FABRIC_CANDIDATE_HARNESSES = [
  "claude-code",
  "opencode",
  "codex",
  "pi",
  "cursor",
  "copilot-cli",
] as const;
export type FabricCandidateHarness = (typeof FABRIC_CANDIDATE_HARNESSES)[number];

export const FabricCandidateHarness = z.enum(FABRIC_CANDIDATE_HARNESSES);
export type FabricCandidateHarnessZod = z.infer<typeof FabricCandidateHarness>;

/** Session ↔ Attempt ↔ Task (kein Worker-Mixing, Konzept §11.3). */
export const SessionCaptureBinding = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    bindingId: FabricId,
    projectId: FabricId,
    factoryId: FabricId,
    taskId: FabricId,
    attemptId: FabricId,
    sessionId: z.string().min(1).max(120),
    harness: z.string().min(1).max(80),
    workspaceId: z.string().min(1).max(120),
    leaseId: FabricId,
    fencingToken: z.string().min(1).max(120),
    capturedAt: z.iso.datetime(),
  })
  .strict();
export type SessionCaptureBinding = z.infer<typeof SessionCaptureBinding>;

/** Checkpoint ↔ Session/Attempt (Trailer allein ist fälschbar). */
export const CheckpointBinding = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    bindingId: FabricId,
    projectId: FabricId,
    taskId: FabricId,
    attemptId: FabricId,
    sessionId: z.string().min(1).max(120),
    checkpointId: z.string().min(1).max(64),
    checkpointObjectRef: z.string().min(1).max(200).nullable().default(null),
    candidateSha: GitSha.nullable().default(null),
    resolved: z.boolean(),
    boundAt: z.iso.datetime(),
  })
  .strict();
export type CheckpointBinding = z.infer<typeof CheckpointBinding>;

export const HookEgressChannel = z.enum([
  "network",
  "cloud_sync",
  "transcript_upload",
  "telemetry",
  "mirror",
  "unauthorized_remote",
]);
export type HookEgressChannel = z.infer<typeof HookEgressChannel>;

export const HookEgressVerdictCode = z.enum([
  "ok",
  "egress_blocked",
  "quarantine_required",
  "unauthorized_channel",
]);
export type HookEgressVerdictCode = z.infer<typeof HookEgressVerdictCode>;

/** Egress-Sperre für Hooks — Konfiguration allein reicht nicht (Konzept §11.7). */
export const HookEgressVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: HookEgressVerdictCode,
    channel: HookEgressChannel.nullable().default(null),
    detail: z.string().max(500),
  })
  .strict();
export type HookEgressVerdict = z.infer<typeof HookEgressVerdict>;

export const QualifiedHarnessAdapter = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    harness: z.string().min(1).max(80),
    capability: EntireCapability,
    adapterVersion: z.string().min(1).max(80),
    entireVersion: z.string().min(1).max(80),
    backend: z.string().min(1).max(80).nullable().default(null),
    headlessOk: z.boolean(),
    worktreeOk: z.boolean(),
    captureOk: z.boolean(),
    qualifiedAt: z.iso.datetime(),
    matrixReportId: FabricId.nullable().default(null),
  })
  .strict();
export type QualifiedHarnessAdapter = z.infer<typeof QualifiedHarnessAdapter>;

/**
 * Hub-Manifest: nur Adapter mit capability=supported und captureOk.
 * Unqualifizierte Harnesses erscheinen nicht (kein stiller Pass).
 */
export const HubHarnessManifest = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId.nullable().default(null),
    entireVersion: z.string().min(1).max(80),
    backend: z.string().min(1).max(80).nullable().default(null),
    adapters: z.array(QualifiedHarnessAdapter).max(32),
    updatedAt: z.iso.datetime(),
    detail: z.string().max(1000),
  })
  .strict();
export type HubHarnessManifest = z.infer<typeof HubHarnessManifest>;

export const FactoryHarnessEmissionKind = z.enum([
  "session_capture",
  "checkpoint_binding",
  "provenance_proposal",
  "oracle_observation",
  "learning_feed",
]);
export type FactoryHarnessEmissionKind = z.infer<typeof FactoryHarnessEmissionKind>;

/**
 * Datei-Emission unter `.factory/evidence/` (Hub liest, schreibt nie).
 * relativePath ist relativ zur Projektwurzel, ohne Traversal.
 */
export const FactoryHarnessEmission = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    kind: FactoryHarnessEmissionKind,
    relativePath: z
      .string()
      .min(1)
      .max(260)
      .regex(/^[A-Za-z0-9._/-]+$/, "relativer Pfad ohne Traversal")
      .refine((p) => !p.includes("..") && !p.startsWith("/"), {
        message: "kein absoluter Pfad / kein ..",
      }),
    digest: ContentDigest.nullable().default(null),
    attemptId: FabricId,
    sessionId: z.string().min(1).max(120).nullable().default(null),
    emittedAt: z.iso.datetime(),
  })
  .strict();
export type FactoryHarnessEmission = z.infer<typeof FactoryHarnessEmission>;

export const FactoryHarnessBundle = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    projectId: FabricId,
    factoryId: FabricId,
    taskId: FabricId,
    attemptId: FabricId,
    profile: FabricProvenanceProfile,
    syncPolicy: FabricSyncPolicy,
    captureStatus: CaptureStatus,
    syncStatus: SyncStatus,
    emissions: z.array(FactoryHarnessEmission).max(32),
    recoverySuggested: z.boolean().default(false),
    detail: z.string().max(1000),
  })
  .strict();
export type FactoryHarnessBundle = z.infer<typeof FactoryHarnessBundle>;

export const SessionCaptureRejectCode = z.enum([
  "ok",
  "session_conflict",
  "attempt_mismatch",
  "workspace_conflict",
  "lease_mismatch",
  "fencing_stale",
  "unqualified_harness",
  "egress_blocked",
  "checkpoint_foreign_session",
  "checkpoint_unresolved",
  "capture_required_missing",
  "manifest_unqualified",
]);
export type SessionCaptureRejectCode = z.infer<typeof SessionCaptureRejectCode>;

export const SessionCaptureVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: SessionCaptureRejectCode,
    detail: z.string().max(500),
    recoverySuggested: z.boolean().default(false),
    bindingId: FabricId.nullable().default(null),
  })
  .strict();
export type SessionCaptureVerdict = z.infer<typeof SessionCaptureVerdict>;
