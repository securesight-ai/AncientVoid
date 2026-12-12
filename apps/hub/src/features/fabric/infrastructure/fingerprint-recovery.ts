/**
 * EPIC-P96 T96.10a / P112 T112.55: Recovery-Budget und Lease-Dedup.
 */
import { createHash } from "node:crypto";
import {
  FABRIC_SCHEMA_VERSION,
  RecoveryLease,
  type FailureCategory,
  type FailureFingerprint as FailureFingerprintT,
  type FingerprintRegistryEntry as FingerprintRegistryEntryT,
  type FingerprintRegistryStatus,
  type RecoveryAction,
  type RecoveryDecision as RecoveryDecisionT,
  type RecoveryLease as RecoveryLeaseT,
} from "@ancientvoid/contracts";
import type { FingerprintSeed } from "./fingerprint-build.ts";

export interface ObserveFingerprintInput {
  seed: FingerprintSeed;
  /** Budget: max. identische Streaks bevor Block (Default 3). */
  identicalStreakLimit?: number;
  /** Bereits verbrauchte Retries/Repairs/Replans für diesen Scope. */
  usedRetries?: number;
  usedRepairs?: number;
  usedReplans?: number;
  maxRetries?: number;
  maxRepairs?: number;
  maxReplans?: number;
  holderId?: string;
  leaseTtlMs?: number;
  /** Bestehende aktive Recovery-Leases (Dedup). */
  activeLeases?: readonly RecoveryLeaseT[];
  /** Optional: Bug-ID bei Bestätigung. */
  bugId?: string | null;
}

export interface ObserveFingerprintResult {
  fingerprint: FailureFingerprintT;
  entry: FingerprintRegistryEntryT;
  decision: RecoveryDecisionT;
  /** True, wenn Registry-Status `new` und noch nicht benachrichtigt. */
  notify: boolean;
}

export function defaultActionForCategory(category: FailureCategory): RecoveryAction {
  switch (category) {
    case "transient":
      return "retry";
    case "implementation":
      return "repair";
    case "integration":
      return "repair";
    case "architecture":
      return "replan";
    case "environment":
      return "recover";
    case "budget":
      return "block";
    case "policy":
      return "block";
    default: {
      const _exhaustive: never = category;
      return _exhaustive;
    }
  }
}

export function slugId(prefix: string, key: string): string {
  const digest = createHash("sha256").update(key, "utf8").digest("hex").slice(0, 12);
  return `${prefix}-${digest}`;
}

export function nextStatus(
  previous: FingerprintRegistryEntryT | undefined,
  exactMatch: boolean,
): { status: FingerprintRegistryStatus; observationCount: number; identicalStreak: number } {
  if (!previous) {
    return { status: "new", observationCount: 1, identicalStreak: 1 };
  }
  const observationCount = previous.observationCount + 1;
  const identicalStreak = exactMatch ? previous.identicalStreak + 1 : 1;
  if (previous.status === "resolved" || previous.status === "mitigated") {
    return { status: "recurring", observationCount, identicalStreak };
  }
  if (previous.status === "new" && observationCount >= 2) {
    return { status: "recurring", observationCount, identicalStreak };
  }
  if (previous.status === "recurring" && identicalStreak >= 2) {
    return { status: "confirmed", observationCount, identicalStreak };
  }
  return { status: previous.status, observationCount, identicalStreak };
}

export function actionWithinBudget(
  preferred: RecoveryAction,
  input: ObserveFingerprintInput,
  identicalStreak: number,
  streakLimit: number,
): { action: RecoveryAction; reason: string } {
  if (preferred === "block") {
    return { action: "block", reason: "Policy-/Budget-Grenze — terminal blockiert" };
  }
  if (identicalStreak >= streakLimit) {
    return {
      action: "block",
      reason: `Identischer Fehler ${identicalStreak}× (≥ Limit ${streakLimit}) — kein weiteres Retry`,
    };
  }

  const usedRetries = input.usedRetries ?? 0;
  const usedRepairs = input.usedRepairs ?? 0;
  const usedReplans = input.usedReplans ?? 0;
  const maxRetries = input.maxRetries ?? 2;
  const maxRepairs = input.maxRepairs ?? 3;
  const maxReplans = input.maxReplans ?? 2;

  if (preferred === "retry" && usedRetries >= maxRetries) {
    return { action: "block", reason: `Retry-Budget erschöpft (${usedRetries}/${maxRetries})` };
  }
  if (preferred === "repair" && usedRepairs >= maxRepairs) {
    return { action: "block", reason: `Repair-Budget erschöpft (${usedRepairs}/${maxRepairs})` };
  }
  if (preferred === "replan" && usedReplans >= maxReplans) {
    return { action: "block", reason: `Replan-Budget erschöpft (${usedReplans}/${maxReplans})` };
  }
  if (preferred === "recover" && usedRepairs >= maxRepairs) {
    return { action: "block", reason: `Recovery-Budget erschöpft (${usedRepairs}/${maxRepairs})` };
  }

  const labels: Record<RecoveryAction, string> = {
    retry: "Transient — begrenzter Retry",
    repair: "Code-/Integrationsfehler — gezielte Reparatur",
    replan: "Architektur/Contract — validierter PlanPatch",
    recover: "Systemstörung — deduplizierter Recovery-Task",
    block: "Terminal blockiert",
  };
  return { action: preferred, reason: labels[preferred] };
}

/**
 * Dedup: gleiche Scope+Gruppierung → bestehende aktive Lease wiederverwenden.
 */
export function acquireRecoveryLease(input: {
  projectId: string;
  scopeId: string;
  groupingDigest: string;
  action: RecoveryAction;
  holderId: string;
  at: string;
  ttlMs: number;
  activeLeases?: readonly RecoveryLeaseT[];
  recoveryTaskId?: string | null;
}): { lease: RecoveryLeaseT; created: boolean } {
  const active = (input.activeLeases ?? []).find(
    (l) =>
      l.revokedAt === null &&
      l.projectId === input.projectId &&
      l.scopeId === input.scopeId &&
      l.groupingDigest === input.groupingDigest &&
      Date.parse(l.expiresAt) > Date.parse(input.at),
  );
  if (active) return { lease: active, created: false };

  const lease = RecoveryLease.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: slugId("rcv", `${input.projectId}:${input.scopeId}:${input.groupingDigest}`),
    projectId: input.projectId,
    scopeId: input.scopeId,
    groupingDigest: input.groupingDigest,
    action: input.action,
    holderId: input.holderId,
    acquiredAt: input.at,
    expiresAt: new Date(Date.parse(input.at) + input.ttlMs).toISOString(),
    revokedAt: null,
    recoveryTaskId: input.recoveryTaskId ?? null,
  });
  return { lease, created: true };
}

