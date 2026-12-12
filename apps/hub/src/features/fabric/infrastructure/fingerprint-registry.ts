/**
 * EPIC-P96 T96.10a: Fingerprint-v2-Registry + Recovery-Entscheidungen.
 * Deduplizierte Recovery-Leases; Fingerprint nie Gate-Waiver (Q11 / AC-P96-4/10).
 * P112 T112.55: Digests/Recovery ausgelagert (N11 ≤400).
 */
import {
  FABRIC_SCHEMA_VERSION,
  FingerprintRegistryEntry,
  RecoveryDecision,
  type FingerprintRegistryEntry as FingerprintRegistryEntryT,
  type RecoveryLease as RecoveryLeaseT,
} from "@ancientvoid/contracts";
import {
  buildFailureFingerprint,
  fingerprintSkipsMandatoryGates,
  requiresReverification,
} from "./fingerprint-build.ts";
import {
  acquireRecoveryLease,
  actionWithinBudget,
  defaultActionForCategory,
  nextStatus,
  slugId,
  type ObserveFingerprintInput,
  type ObserveFingerprintResult,
} from "./fingerprint-recovery.ts";

export type { FingerprintSeed } from "./fingerprint-build.ts";
export {
  buildFailureFingerprint,
  computeExactDigest,
  computeGroupingDigest,
  fingerprintSkipsMandatoryGates,
  normalizeFailureText,
  requiresReverification,
} from "./fingerprint-build.ts";
export {
  acquireRecoveryLease,
  type ObserveFingerprintInput,
  type ObserveFingerprintResult,
} from "./fingerprint-recovery.ts";

const DEFAULT_IDENTICAL_STREAK_LIMIT = 3;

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


