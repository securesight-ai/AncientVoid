import { z } from "zod";
import { ContentDigest, FABRIC_SCHEMA_VERSION, FabricId, GitSha } from "./common.ts";

/**
 * EPIC-P96 T96.10a / ADR-0143: Failure-Fingerprint v2 + Recovery-Lease.
 * Bekannte Fingerprints überspringen keine Pflichtgates (AC-P96-4/10, Q11).
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Fehlerklassifikation → Hub-Reaktion (Konzept §9). */
export const FailureCategory = z.enum([
  "transient",
  "implementation",
  "integration",
  "architecture",
  "environment",
  "budget",
  "policy",
]);
export type FailureCategory = z.infer<typeof FailureCategory>;

/** Verifikations-Gate, an dem der Fehler beobachtet wurde. */
export const VerificationGate = z.enum([
  "unit",
  "contract",
  "integration",
  "e2e",
  "security",
  "release",
  "policy",
  "budget",
  "capture",
  "other",
]);
export type VerificationGate = z.infer<typeof VerificationGate>;

/**
 * Registry-Lebenszyklus eines Fingerprints.
 * `mitigated`/`resolved` sind Beobachtungszustände — nie Gate-Waivers.
 */
export const FingerprintRegistryStatus = z.enum([
  "new",
  "recurring",
  "confirmed",
  "mitigated",
  "resolved",
]);
export type FingerprintRegistryStatus = z.infer<typeof FingerprintRegistryStatus>;

/** Hub-Aktion nach Klassifikation (begrenzte Retries; terminal ehrlich). */
export const RecoveryAction = z.enum(["retry", "repair", "replan", "recover", "block"]);
export type RecoveryAction = z.infer<typeof RecoveryAction>;

/**
 * FailureFingerprint v2 (Konzept §9): exakter Digest + Gruppierungs-Digest.
 * Volatile Werte gehören nicht in `normalizedFailure` / Digests.
 */
export const FailureFingerprint = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    /** Exakter Digest über alle Felder (sha256:…). */
    exactDigest: ContentDigest,
    /** Gruppierender Digest (ohne volatile Attempt-/SHA-Details). */
    groupingDigest: ContentDigest,
    category: FailureCategory,
    gate: VerificationGate,
    oracleId: FabricId.nullable().default(null),
    errorCode: z.string().min(1).max(80).nullable().default(null),
    component: z.string().min(1).max(120).nullable().default(null),
    /** Redigierter, normalisierter Fehlertext (keine Secrets/Timestamps). */
    normalizedFailure: z.string().min(1).max(500),
    dependencyVersion: z.string().min(1).max(80).nullable().default(null),
    contractRevision: z.number().int().positive(),
    /** Optionaler Base-/Candidate-Kontext (nicht Teil des groupingDigest). */
    baseSha: GitSha.nullable().default(null),
    candidateSha: GitSha.nullable().default(null),
    scopeId: FabricId,
    projectId: FabricId,
    recordedAt: IsoUtc,
  })
  .strict();
export type FailureFingerprint = z.infer<typeof FailureFingerprint>;

/** Persistierter Registry-Eintrag je Gruppierungs-Fingerprint. */
export const FingerprintRegistryEntry = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    scopeId: FabricId,
    groupingDigest: ContentDigest,
    exactDigest: ContentDigest,
    category: FailureCategory,
    gate: VerificationGate,
    status: FingerprintRegistryStatus,
    observationCount: z.number().int().positive().max(10_000),
    identicalStreak: z.number().int().positive().max(10_000),
    firstSeenAt: IsoUtc,
    lastSeenAt: IsoUtc,
    bugId: z.string().min(1).max(80).nullable().default(null),
    /** Redigiertes Beispiel (K5); nie Roh-Logs. */
    exampleFailure: z.string().max(500).nullable().default(null),
    notified: z.boolean().default(false),
  })
  .strict();
export type FingerprintRegistryEntry = z.infer<typeof FingerprintRegistryEntry>;

/**
 * Deduplizierte Recovery-Lease: gleicher Scope+Gruppierung → höchstens eine
 * aktive Lease (AC-P96-4).
 */
export const RecoveryLease = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    scopeId: FabricId,
    groupingDigest: ContentDigest,
    action: RecoveryAction,
    holderId: z.string().min(1).max(120),
    acquiredAt: IsoUtc,
    expiresAt: IsoUtc,
    revokedAt: IsoUtc.nullable().default(null),
    /** Task-ID des gemeinsamen Recovery-Tasks, falls erzeugt. */
    recoveryTaskId: FabricId.nullable().default(null),
  })
  .strict();
export type RecoveryLease = z.infer<typeof RecoveryLease>;

/** Deterministische Hub-Entscheidung nach Fingerprint-Beobachtung. */
export const RecoveryDecision = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    action: RecoveryAction,
    reason: z.string().min(1).max(500),
    fingerprintId: FabricId,
    groupingDigest: ContentDigest,
    identicalStreak: z.number().int().positive(),
    /** Immer false: Fingerprint ist kein Gate-Waiver (Q11). */
    skipsMandatoryGates: z.literal(false),
    /** Immer true nach Retry/Repair/Recover/Replan. */
    requiresReverification: z.boolean(),
    lease: RecoveryLease.nullable().default(null),
    registryStatus: FingerprintRegistryStatus,
    at: IsoUtc,
  })
  .strict();
export type RecoveryDecision = z.infer<typeof RecoveryDecision>;
