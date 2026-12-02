import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  FabricProvenanceProfile,
  FabricSyncPolicy,
  GitSha,
} from "./common.ts";
import { CaptureStatus, SyncStatus } from "./provenance.ts";

/**
 * EPIC-P96 T96.13a / ADR-0143: Fabric-interne EntireAdapter-Verträge.
 * Keine Entire-Server-API — nur Broker-seitige Ergebnisse der Adapter-Methoden
 * (probe/prepare/observe/resolve/syncApproved/restoreContext/cleanup).
 */

/** Harness-/CLI-Fähigkeit laut Spike-Matrix (Konzept §11.8). */
export const EntireCapability = z.enum(["supported", "unsupported", "unavailable"]);
export type EntireCapability = z.infer<typeof EntireCapability>;

export const EntireAdapterStatus = z.enum(["ready", "deferred", "unavailable"]);
export type EntireAdapterStatus = z.infer<typeof EntireAdapterStatus>;

export const EntireProbeResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    capability: EntireCapability,
    adapterStatus: EntireAdapterStatus,
    entireVersion: z.string().min(1).max(80).nullable().default(null),
    backend: z.string().min(1).max(80).nullable().default(null),
    harness: z.string().min(1).max(80).nullable().default(null),
    detail: z.string().max(500),
  })
  .strict();
export type EntireProbeResult = z.infer<typeof EntireProbeResult>;

export const EntirePrepareResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    prepared: z.boolean(),
    captureStatus: CaptureStatus,
    detail: z.string().max(500),
  })
  .strict();
export type EntirePrepareResult = z.infer<typeof EntirePrepareResult>;

export const EntireObserveResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    captureStatus: CaptureStatus,
    syncStatus: SyncStatus,
    sessionIds: z.array(z.string().min(1).max(120)).max(32).default([]),
    checkpointIds: z.array(z.string().min(1).max(64)).max(32).default([]),
    detail: z.string().max(500),
  })
  .strict();
export type EntireObserveResult = z.infer<typeof EntireObserveResult>;

export const EntireResolveResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    checkpointObjectRefs: z.array(z.string().min(1).max(200)).max(32).default([]),
    unresolvedIds: z.array(z.string().min(1).max(64)).max(32).default([]),
    detail: z.string().max(500),
  })
  .strict();
export type EntireResolveResult = z.infer<typeof EntireResolveResult>;

export const EntireSyncApprovedResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    approved: z.boolean(),
    syncStatus: SyncStatus,
    remote: z.string().max(500).nullable().default(null),
    detail: z.string().max(500),
  })
  .strict();
export type EntireSyncApprovedResult = z.infer<typeof EntireSyncApprovedResult>;

export const EntireRestoreContextResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    restored: z.boolean(),
    detail: z.string().max(500),
  })
  .strict();
export type EntireRestoreContextResult = z.infer<typeof EntireRestoreContextResult>;

export const EntireCleanupResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    cleaned: z.boolean(),
    detail: z.string().max(500),
  })
  .strict();
export type EntireCleanupResult = z.infer<typeof EntireCleanupResult>;

/**
 * Broker-Validierung eines Worker-Vorschlags (Q24 / AC-P96-12).
 * Worker liefern keine vertrauenswürdigen Selbstbescheinigungen.
 */
export const ProvenanceValidationCode = z.enum([
  "ok",
  "schema_invalid",
  "forged_ids",
  "stale_revision",
  "stale_sha",
  "stale_contract",
  "checkpoint_missing",
  "capture_required_missing",
  "sync_policy_violation",
  "quarantined",
  "profile_downgrade",
]);
export type ProvenanceValidationCode = z.infer<typeof ProvenanceValidationCode>;

export const ProvenanceValidation = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: ProvenanceValidationCode,
    detail: z.string().max(2_000),
    captureStatus: CaptureStatus,
    syncStatus: SyncStatus,
    /** required + fehlendes Capture → begrenzte Capture-Recovery vorschlagen. */
    recoverySuggested: z.boolean().default(false),
    /** Für Release-Gate: Manifest gilt als „present“ (best-effort kann ohne Capture present sein). */
    provenancePresent: z.boolean(),
    profile: FabricProvenanceProfile,
    syncPolicy: FabricSyncPolicy,
    contractDigest: ContentDigest.nullable().default(null),
    baseSha: GitSha.nullable().default(null),
    candidateSha: GitSha.nullable().default(null),
    attemptId: FabricId.nullable().default(null),
  })
  .strict();
export type ProvenanceValidation = z.infer<typeof ProvenanceValidation>;
