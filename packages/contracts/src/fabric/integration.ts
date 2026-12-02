import { z } from "zod";
import {
  FABRIC_SCHEMA_VERSION,
  FabricId,
  GitSha,
  RequirementId,
} from "./common.ts";

/**
 * EPIC-P96 T96.8 / ADR-0143: kombinierter Integrationskandidat, Release-Gate,
 * Merge-Queue (CAS) und Abschlussbericht. Builder-Promotion ist verboten.
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Ein Task-/Factory-SHA, der in den kombinierten Kandidaten eingeht. */
export const IntegrationConstituent = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    taskId: FabricId,
    factoryId: FabricId,
    candidateSha: GitSha,
  })
  .strict();
export type IntegrationConstituent = z.infer<typeof IntegrationConstituent>;

/**
 * Kombinierter Kandidat auf dem Integrationsref.
 * `baseSha` = erwarteter Tip des Zielbranchs zum Prüf-/Build-Zeitpunkt (CAS).
 */
export const IntegrationCandidate = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    baseSha: GitSha,
    combinedSha: GitSha,
    constituents: z.array(IntegrationConstituent).min(1).max(64),
    planRevision: z.number().int().positive(),
    builtAt: IsoUtc,
  })
  .strict();
export type IntegrationCandidate = z.infer<typeof IntegrationCandidate>;

export const ReleaseGateCode = z.enum([
  "ok",
  "builder_promotion_forbidden",
  "missing_capability",
  "promotion_ask",
  "promotion_shadowed",
  "evidence_missing",
  "evidence_stale",
  "evidence_unknown",
  "evidence_fail",
  "evidence_sha_mismatch",
  "target_drift",
  "combined_fail",
  "ownership_conflict",
  "provenance_required_missing",
  "provenance_forged",
  "provenance_stale",
  "provenance_quarantined",
  "sync_policy_violation",
  "cancelled",
]);
export type ReleaseGateCode = z.infer<typeof ReleaseGateCode>;

export const ReleaseGateVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: ReleaseGateCode,
    detail: z.string().max(2_000),
    satisfied: z.array(RequirementId).max(256).default([]),
    blocked: z.array(RequirementId).max(256).default([]),
    candidateSha: GitSha.nullable().default(null),
  })
  .strict();
export type ReleaseGateVerdict = z.infer<typeof ReleaseGateVerdict>;

export const MergeQueueEntryStatus = z.enum([
  "queued",
  "promoting",
  "merged",
  "rejected",
  "cas_failed",
  "cancelled",
]);
export type MergeQueueEntryStatus = z.infer<typeof MergeQueueEntryStatus>;

/** Serialisierte Merge-Queue mit CAS gegen `expectedBaseSha` (AC-P96-6/7). */
export const MergeQueueEntry = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    candidateId: FabricId,
    expectedBaseSha: GitSha,
    candidateSha: GitSha,
    idempotencyKey: z.string().min(1).max(200),
    status: MergeQueueEntryStatus,
    mergedAt: IsoUtc.nullable().default(null),
    finalSha: GitSha.nullable().default(null),
    createdAt: IsoUtc,
  })
  .strict();
export type MergeQueueEntry = z.infer<typeof MergeQueueEntry>;

export const CompletionReportStatus = z.enum([
  "completed",
  "shadowed",
  "blocked",
  "failed",
  "cancelled",
  "budget_exhausted",
]);
export type CompletionReportStatus = z.infer<typeof CompletionReportStatus>;

/** Abschlussbericht — `completed` nur mit belegten Pflicht-REQ auf integriertem SHA. */
export const CompletionReport = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    status: CompletionReportStatus,
    finalSha: GitSha.nullable().default(null),
    baseSha: GitSha,
    targetRef: z.string().min(1).max(200),
    planRevision: z.number().int().positive(),
    satisfiedRequirements: z.array(RequirementId).max(256).default([]),
    blockedRequirements: z.array(RequirementId).max(256).default([]),
    evidenceIds: z.array(FabricId).max(512).default([]),
    mergeIdempotencyKey: z.string().max(200).nullable().default(null),
    note: z.string().max(2_000).nullable().default(null),
    recordedAt: IsoUtc,
  })
  .strict();
export type CompletionReport = z.infer<typeof CompletionReport>;
