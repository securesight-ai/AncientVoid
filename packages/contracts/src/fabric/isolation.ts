import { z } from "zod";
import { FABRIC_SCHEMA_VERSION, FabricId, GitSha } from "./common.ts";
import { EntireCapability } from "./entire-adapter.ts";

/**
 * EPIC-P96 T96.6 / ADR-0143: Spike-Verträge für Isolation, Base-Orakel,
 * Merge-Strategie und Entire-Harness-Matrix (Konzept §11.2 / §11.8).
 * Keine Produktions-Merge-Freigabe — Mess-/Entscheidungsartefakte.
 */

/** Workspace-Isolation: Worktree nur bei nachgewiesener Admin-Trennung. */
export const FabricIsolationMode = z.enum(["worktree", "disposable_clone"]);
export type FabricIsolationMode = z.infer<typeof FabricIsolationMode>;

export const FabricIsolationReason = z.enum([
  "shared_git_admin",
  "no_sandbox_claim",
  "builder_can_reach_siblings",
  "sandbox_and_no_shared_admin",
  "safe_default_clone",
]);
export type FabricIsolationReason = z.infer<typeof FabricIsolationReason>;

export const FabricIsolationDecision = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    mode: FabricIsolationMode,
    reason: FabricIsolationReason,
    sharedGitAdminAccess: z.boolean(),
    sandboxClaimed: z.boolean(),
    builderCanReachSiblingWorkspaces: z.boolean(),
    detail: z.string().max(500),
  })
  .strict();
export type FabricIsolationDecision = z.infer<typeof FabricIsolationDecision>;

/** Bugfix-Baseline vs. autorisierte Alternative (Konzept §441). */
export const BaseOracleKind = z.enum([
  "bugfix_baseline",
  "feature_smoke",
  "skipped_authorized",
]);
export type BaseOracleKind = z.infer<typeof BaseOracleKind>;

export const BaseOracleFailureClass = z.enum(["functional", "setup", "unknown"]);
export type BaseOracleFailureClass = z.infer<typeof BaseOracleFailureClass>;

export const BaseOracleCode = z.enum([
  "ok",
  "base_not_red",
  "setup_failure_not_valid_red",
  "candidate_not_green",
  "sha_mismatch",
  "missing_authorized_alternative",
  "incomplete_evidence",
]);
export type BaseOracleCode = z.infer<typeof BaseOracleCode>;

export const BaseOracleVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: BaseOracleCode,
    kind: BaseOracleKind,
    baseSha: GitSha,
    candidateSha: GitSha,
    detail: z.string().max(500),
  })
  .strict();
export type BaseOracleVerdict = z.infer<typeof BaseOracleVerdict>;

/**
 * Merge-Modi aus Spike-Matrix (§11.8). Squash/Rebase brauchen explizites
 * Lineage-Mapping; Merge-Commit ist Default für nachvollziehbare Eltern.
 */
export const FabricMergeStrategy = z.enum([
  "merge_commit",
  "squash",
  "rebase",
  "conflict_recovery",
]);
export type FabricMergeStrategy = z.infer<typeof FabricMergeStrategy>;

export const MergeLineageAssessment = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    strategy: FabricMergeStrategy,
    lineagePreserved: z.boolean(),
    requiresExplicitMapping: z.boolean(),
    parentCount: z.number().int().nonnegative().max(16),
    detail: z.string().max(500),
  })
  .strict();
export type MergeLineageAssessment = z.infer<typeof MergeLineageAssessment>;

export const HarnessMatrixCell = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    harness: z.string().min(1).max(80),
    capability: EntireCapability,
    headlessOk: z.boolean(),
    worktreeOk: z.boolean(),
    captureOk: z.boolean(),
    notes: z.string().max(500),
  })
  .strict();
export type HarnessMatrixCell = z.infer<typeof HarnessMatrixCell>;

export const HarnessMatrixReport = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    entireVersion: z.string().min(1).max(80),
    backend: z.string().min(1).max(80).nullable().default(null),
    pinnedAt: z.iso.datetime(),
    rows: z.array(HarnessMatrixCell).min(1).max(32),
    detail: z.string().max(1000),
  })
  .strict();
export type HarnessMatrixReport = z.infer<typeof HarnessMatrixReport>;

export const FabricSpikeTopic = z.enum([
  "isolation",
  "base_oracle",
  "merge_strategy",
  "entire_harness",
]);
export type FabricSpikeTopic = z.infer<typeof FabricSpikeTopic>;

export const FabricSpikeFinding = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    topic: FabricSpikeTopic,
    decision: z.string().min(1).max(200),
    evidence: z.string().min(1).max(1000),
    realMergesPerformed: z.literal(false),
  })
  .strict();
export type FabricSpikeFinding = z.infer<typeof FabricSpikeFinding>;
