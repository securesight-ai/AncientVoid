import { createHash } from "node:crypto";
import {
  FABRIC_SCHEMA_VERSION,
  FailureFingerprint,
  FingerprintRegistryEntry,
  RecoveryDecision,
  RecoveryLease,
  type FailureCategory,
  type FailureFingerprint as FailureFingerprintT,
  type FingerprintRegistryEntry as FingerprintRegistryEntryT,
  type FingerprintRegistryStatus,
  type RecoveryAction,
  type RecoveryDecision as RecoveryDecisionT,
  type RecoveryLease as RecoveryLeaseT,
  type VerificationGate,
} from "@ancientvoid/contracts";
import type { FabricHash } from "../application/ports.ts";

/** Standard-Hash über node:crypto — Composition kann später einen anderen Hafen reichen. */
const defaultFabricHash: FabricHash = {
  digest(value: unknown): `sha256:${string}` {
    const payload = JSON.stringify(value);
    return `sha256:${createHash("sha256").update(payload, "utf8").digest("hex")}`;
  },
};

/**
 * EPIC-P96 T96.10a: Fingerprint-v2-Registry + Recovery-Entscheidungen.
 * Deduplizierte Recovery-Leases; Fingerprint nie Gate-Waiver (Q11 / AC-P96-4/10).
 */

const DEFAULT_IDENTICAL_STREAK_LIMIT = 3;

export interface FingerprintSeed {
  category: FailureCategory;
  gate: VerificationGate;
  normalizedFailure: string;
  contractRevision: number;
  scopeId: string;
  projectId: string;
  recordedAt: string;
  oracleId?: string | null;
  errorCode?: string | null;
  component?: string | null;
  dependencyVersion?: string | null;
  baseSha?: string | null;
  candidateSha?: string | null;
}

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

function digestOf(parts: unknown, hash: FabricHash = defaultFabricHash): `sha256:${string}` {
  return hash.digest(parts);
}

/** Volatile Reste aus Fehlertexten entfernen (Timestamps, UUIDs, absolute Pfade). */
export function normalizeFailureText(raw: string): string {
  return raw
    .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, "<ts>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b[0-9a-f]{40}\b/gi, "<sha>")
    .replace(/\/(?:home|tmp|var|mnt)\/[^\s:]+/g, "<path>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

export function computeExactDigest(seed: FingerprintSeed): `sha256:${string}` {
  return digestOf({
    v: FABRIC_SCHEMA_VERSION,
    kind: "exact",
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure: normalizeFailureText(seed.normalizedFailure),
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    baseSha: seed.baseSha ?? null,
    candidateSha: seed.candidateSha ?? null,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
  });
}

/** Gruppierung ohne Base/Candidate-SHA — gleiche Störung über Attempts hinweg. */
export function computeGroupingDigest(seed: FingerprintSeed): `sha256:${string}` {
  return digestOf({
    v: FABRIC_SCHEMA_VERSION,
    kind: "group",
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure: normalizeFailureText(seed.normalizedFailure),
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
  });
}

export function buildFailureFingerprint(seed: FingerprintSeed): FailureFingerprintT {
  const normalizedFailure = normalizeFailureText(seed.normalizedFailure);
  return FailureFingerprint.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    exactDigest: computeExactDigest({ ...seed, normalizedFailure }),
    groupingDigest: computeGroupingDigest({ ...seed, normalizedFailure }),
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure,
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    baseSha: seed.baseSha ?? null,
    candidateSha: seed.candidateSha ?? null,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
    recordedAt: seed.recordedAt,
  });
}

/** Q11 / AC-P96-10: Fingerprint ist nie ein Skip von Pflichtgates. */
export function fingerprintSkipsMandatoryGates(
  _entry: FingerprintRegistryEntryT | null | undefined,
): false {
  return false;
}

/** Nach Retry/Repair/Recover/Replan immer unabhängig erneut prüfen. */
export function requiresReverification(action: RecoveryAction): boolean {
  return action !== "block";
}

function defaultActionForCategory(category: FailureCategory): RecoveryAction {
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

function slugId(prefix: string, key: string): string {
  const digest = createHash("sha256").update(key, "utf8").digest("hex").slice(0, 12);
  return `${prefix}-${digest}`;
}

function nextStatus(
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

function actionWithinBudget(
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

/**
 * In-Memory Fingerprint-Registry (pro Projekt/Hub-Lauf). Persistenz folgt K7
 * über Aufrufer (Store/Outbox); hier deterministische Beobachtung + Entscheidung.
 */
export class FabricFingerprintRegistry {
  private readonly byGrouping = new Map<string, FingerprintRegistryEntryT>();

  constructor(entries: readonly FingerprintRegistryEntryT[] = []) {
    for (const entry of entries) {
      this.byGrouping.set(entry.groupingDigest, entry);
    }
  }

  entries(): FingerprintRegistryEntryT[] {
    return [...this.byGrouping.values()];
  }

  get(groupingDigest: string): FingerprintRegistryEntryT | undefined {
    return this.byGrouping.get(groupingDigest);
  }

  /**
   * Beobachtet einen Fehlschlag, aktualisiert Registry und entscheidet
   * Retry/Repair/Replan/Recover/Block. Fingerprint setzt nie skipsMandatoryGates.
   */
  observe(input: ObserveFingerprintInput): ObserveFingerprintResult {
    const fingerprint = buildFailureFingerprint(input.seed);
    const previous = this.byGrouping.get(fingerprint.groupingDigest);
    const exactMatch = previous !== undefined && previous.exactDigest === fingerprint.exactDigest;
    const next = nextStatus(previous, exactMatch);
    const streak = next.identicalStreak;

    const entry = FingerprintRegistryEntry.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: previous?.id ?? slugId("fp", fingerprint.groupingDigest),
      projectId: fingerprint.projectId,
      scopeId: fingerprint.scopeId,
      groupingDigest: fingerprint.groupingDigest,
      exactDigest: fingerprint.exactDigest,
      category: fingerprint.category,
      gate: fingerprint.gate,
      status: next.status,
      observationCount: next.observationCount,
      identicalStreak: streak,
      firstSeenAt: previous?.firstSeenAt ?? fingerprint.recordedAt,
      lastSeenAt: fingerprint.recordedAt,
      bugId: input.bugId ?? previous?.bugId ?? null,
      exampleFailure: fingerprint.normalizedFailure,
      notified: previous?.notified ?? false,
    });

    const preferred = defaultActionForCategory(fingerprint.category);
    const streakLimit = input.identicalStreakLimit ?? DEFAULT_IDENTICAL_STREAK_LIMIT;
    const { action, reason } = actionWithinBudget(preferred, input, streak, streakLimit);

    let lease: RecoveryLeaseT | null = null;
    if (action === "recover" || action === "repair" || action === "retry" || action === "replan") {
      // Environment: deduplizierte Recovery-Lease; andere Aktionen ohne Shared-Lease.
      if (action === "recover") {
        const acquired = acquireRecoveryLease({
          projectId: fingerprint.projectId,
          scopeId: fingerprint.scopeId,
          groupingDigest: fingerprint.groupingDigest,
          action,
          holderId: input.holderId ?? "fabric-hub",
          at: fingerprint.recordedAt,
          ttlMs: input.leaseTtlMs ?? 900_000,
          ...(input.activeLeases ? { activeLeases: input.activeLeases } : {}),
          recoveryTaskId: slugId("task-rcv", fingerprint.groupingDigest),
        });
        lease = acquired.lease;
      }
    }

    const notify = next.status === "new" && !entry.notified;
    if (notify) {
      entry.notified = true;
    }
    this.byGrouping.set(entry.groupingDigest, entry);

    const decision = RecoveryDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      action,
      reason,
      fingerprintId: entry.id,
      groupingDigest: fingerprint.groupingDigest,
      identicalStreak: streak,
      skipsMandatoryGates: false,
      requiresReverification: requiresReverification(action),
      lease,
      registryStatus: entry.status,
      at: fingerprint.recordedAt,
    });

    // Invariante Q11: auch bekannte/mitigated Einträge überspringen nichts.
    if (fingerprintSkipsMandatoryGates(entry) !== false) {
      throw new Error("invariant: fingerprint must never skip mandatory gates");
    }

    return { fingerprint, entry, decision, notify };
  }

  markMitigated(groupingDigest: string, at: string): FingerprintRegistryEntryT | undefined {
    const prev = this.byGrouping.get(groupingDigest);
    if (!prev) return undefined;
    const next = FingerprintRegistryEntry.parse({
      ...prev,
      status: "mitigated",
      lastSeenAt: at,
    });
    this.byGrouping.set(groupingDigest, next);
    return next;
  }

  markResolved(groupingDigest: string, at: string): FingerprintRegistryEntryT | undefined {
    const prev = this.byGrouping.get(groupingDigest);
    if (!prev) return undefined;
    const next = FingerprintRegistryEntry.parse({
      ...prev,
      status: "resolved",
      lastSeenAt: at,
      identicalStreak: 1,
    });
    this.byGrouping.set(groupingDigest, next);
    return next;
  }
}

/**
 * Pflichtgates bleiben verbindlich — bekannter Fingerprint ändert das nicht.
 * Rückgabe immer die unveränderte Gate-Liste (AC-P96-10 / Q11).
 */
export function requiredGatesAfterFingerprint(
  requiredGates: readonly string[],
  entry: FingerprintRegistryEntryT | null | undefined,
): string[] {
  void entry;
  void fingerprintSkipsMandatoryGates(entry);
  return [...requiredGates];
}
