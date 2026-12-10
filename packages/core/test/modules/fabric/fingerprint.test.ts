import { describe, expect, it } from "vitest";
import {
  FABRIC_SCHEMA_VERSION,
  FailureFingerprint,
  FingerprintRegistryEntry,
  RecoveryDecision,
  RecoveryLease,
} from "@ancientvoid/contracts";
import {
  FabricFingerprintRegistry,
  acquireRecoveryLease,
  buildFailureFingerprint,
  computeExactDigest,
  computeGroupingDigest,
  fingerprintSkipsMandatoryGates,
  normalizeFailureText,
  requiredGatesAfterFingerprint,
  requiresReverification,
  type FingerprintSeed,
} from "../../../../../apps/hub/src/features/fabric/infrastructure/fingerprint-registry.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = "2026-12-02T04:00:00.000Z";

function seed(partial: Partial<FingerprintSeed> = {}): FingerprintSeed {
  return {
    category: "environment",
    gate: "integration",
    normalizedFailure: "ENOENT: dependency cache missing at /tmp/cache/foo",
    contractRevision: 2,
    scopeId: "scope-deps",
    projectId: "project-fabric",
    recordedAt: at,
    errorCode: "ENOENT",
    component: "deps-cache",
    dependencyVersion: "1.2.3",
    baseSha: sha(1),
    candidateSha: sha(2),
    ...partial,
  };
}

describe("EPIC-P96 T96.10a: Fingerprint v2 Digests", () => {
  it("ist stabil bei identischen Inputs und unterscheidet Komponenten", () => {
    const a = computeExactDigest(seed());
    const b = computeExactDigest(seed());
    expect(a).toBe(b);
    expect(a.startsWith("sha256:")).toBe(true);

    const changedError = computeExactDigest(seed({ normalizedFailure: "andere Ursache" }));
    expect(changedError).not.toBe(a);

    const changedComponent = computeExactDigest(seed({ component: "other" }));
    expect(changedComponent).not.toBe(a);
  });

  it("Grouping ignoriert Base/Candidate-SHA; Exact nicht", () => {
    const g1 = computeGroupingDigest(seed({ baseSha: sha(1), candidateSha: sha(2) }));
    const g2 = computeGroupingDigest(seed({ baseSha: sha(3), candidateSha: sha(4) }));
    expect(g1).toBe(g2);

    const e1 = computeExactDigest(seed({ baseSha: sha(1), candidateSha: sha(2) }));
    const e2 = computeExactDigest(seed({ baseSha: sha(3), candidateSha: sha(4) }));
    expect(e1).not.toBe(e2);
  });

  it("normalisiert volatile Reste (Timestamp, UUID, SHA, Pfad)", () => {
    const n = normalizeFailureText(
      `fail at 2026-12-02T04:00:00.000Z id=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee sha=${sha(9)} path=/home/silenttz/x`,
    );
    expect(n).not.toMatch(/2026-12-02/);
    expect(n).toContain("<ts>");
    expect(n).toContain("<uuid>");
    expect(n).toContain("<sha>");
    expect(n).toContain("<path>");
  });
});

describe("EPIC-P96 T96.10a: Registry Status und Dedup-Lease (AC-P96-4)", () => {
  it("new → recurring → confirmed; genau eine Notify bei new", () => {
    const registry = new FabricFingerprintRegistry();
    const first = registry.observe({ seed: seed() });
    expect(first.entry.status).toBe("new");
    expect(first.notify).toBe(true);

    const second = registry.observe({
      seed: seed({ recordedAt: "2026-12-02T04:01:00.000Z" }),
    });
    expect(second.entry.status).toBe("recurring");
    expect(second.notify).toBe(false);
    expect(second.entry.observationCount).toBe(2);
    expect(second.entry.identicalStreak).toBe(2);

    const third = registry.observe({
      seed: seed({ recordedAt: "2026-12-02T04:02:00.000Z" }),
    });
    expect(third.entry.status).toBe("confirmed");
    expect(third.entry.identicalStreak).toBe(3);
  });

  it("gleiche Infrastrukturstörung → höchstens eine aktive Recovery-Lease", () => {
    const registry = new FabricFingerprintRegistry();
    const first = registry.observe({
      seed: seed({ category: "environment" }),
      holderId: "worker-a",
    });
    expect(first.decision.action).toBe("recover");
    expect(first.decision.lease).not.toBeNull();

    const second = registry.observe({
      seed: seed({
        category: "environment",
        recordedAt: "2026-12-02T04:05:00.000Z",
        candidateSha: sha(8),
      }),
      holderId: "worker-b",
      activeLeases: first.decision.lease ? [first.decision.lease] : [],
    });
    expect(second.decision.action).toBe("recover");
    expect(second.decision.lease?.id).toBe(first.decision.lease?.id);

    const direct = acquireRecoveryLease({
      projectId: "project-fabric",
      scopeId: "scope-deps",
      groupingDigest: first.fingerprint.groupingDigest,
      action: "recover",
      holderId: "worker-c",
      at: "2026-12-02T04:06:00.000Z",
      ttlMs: 900_000,
      activeLeases: first.decision.lease ? [first.decision.lease] : [],
    });
    expect(direct.created).toBe(false);
    expect(direct.lease.id).toBe(first.decision.lease?.id);
  });

  it("unveränderte Wiederholfehler → Block nach Streak-Limit (kein Endlos-Retry)", () => {
    const registry = new FabricFingerprintRegistry();
    const s = seed({ category: "transient", gate: "unit", normalizedFailure: "timeout" });
    let last = registry.observe({ seed: s, identicalStreakLimit: 3, maxRetries: 10 });
    expect(last.decision.action).toBe("retry");

    last = registry.observe({
      seed: { ...s, recordedAt: "2026-12-02T04:01:00.000Z" },
      identicalStreakLimit: 3,
      maxRetries: 10,
    });
    expect(last.decision.action).toBe("retry");

    last = registry.observe({
      seed: { ...s, recordedAt: "2026-12-02T04:02:00.000Z" },
      identicalStreakLimit: 3,
      maxRetries: 10,
    });
    expect(last.decision.action).toBe("block");
    expect(last.decision.requiresReverification).toBe(false);
  });
});

describe("EPIC-P96 T96.10a: Retry/Repair/Replan/Block + Q11 Gate-Waiver", () => {
  it("Implementation → repair; Architecture → replan; Policy/Budget → block", () => {
    const registry = new FabricFingerprintRegistry();
    expect(
      registry.observe({ seed: seed({ category: "implementation", gate: "unit" }) }).decision.action,
    ).toBe("repair");
    expect(
      registry.observe({
        seed: seed({
          category: "architecture",
          gate: "contract",
          scopeId: "scope-arch",
          normalizedFailure: "contract drift",
        }),
      }).decision.action,
    ).toBe("replan");
    expect(
      registry.observe({
        seed: seed({
          category: "policy",
          gate: "policy",
          scopeId: "scope-pol",
          normalizedFailure: "denied",
        }),
      }).decision.action,
    ).toBe("block");
    expect(
      registry.observe({
        seed: seed({
          category: "budget",
          gate: "budget",
          scopeId: "scope-bud",
          normalizedFailure: "exhausted",
        }),
      }).decision.action,
    ).toBe("block");
  });

  it("Fingerprint überspringt keine Pflichtgates — auch mitigated/resolved (Q11 / AC-P96-10)", () => {
    const registry = new FabricFingerprintRegistry();
    const observed = registry.observe({ seed: seed({ category: "implementation" }) });
    expect(observed.decision.skipsMandatoryGates).toBe(false);
    expect(fingerprintSkipsMandatoryGates(observed.entry)).toBe(false);

    const required = ["unit-tests", "contract-tests", "e2e", "security-checks"];
    expect(requiredGatesAfterFingerprint(required, observed.entry)).toEqual(required);

    const mitigated = registry.markMitigated(observed.entry.groupingDigest, "2026-12-02T05:00:00.000Z");
    expect(mitigated?.status).toBe("mitigated");
    expect(requiredGatesAfterFingerprint(required, mitigated)).toEqual(required);
    expect(fingerprintSkipsMandatoryGates(mitigated)).toBe(false);

    const resolved = registry.markResolved(observed.entry.groupingDigest, "2026-12-02T06:00:00.000Z");
    expect(resolved?.status).toBe("resolved");
    expect(requiredGatesAfterFingerprint(required, resolved)).toEqual(required);

    // Codefehler: Repair, aber kein pauschaler Skip
    expect(observed.decision.action).toBe("repair");
    expect(requiresReverification("repair")).toBe(true);
    expect(requiresReverification("block")).toBe(false);
  });

  it("Repair-Budget erschöpft → ehrlicher Block", () => {
    const registry = new FabricFingerprintRegistry();
    const decision = registry.observe({
      seed: seed({ category: "implementation", scopeId: "scope-repair" }),
      usedRepairs: 3,
      maxRepairs: 3,
    }).decision;
    expect(decision.action).toBe("block");
    expect(decision.reason).toMatch(/Repair-Budget/);
  });
});

describe("EPIC-P96 T96.10a: Contract-Schemas", () => {
  it("parst FailureFingerprint / RegistryEntry / RecoveryLease / Decision", () => {
    const fp = buildFailureFingerprint(seed());
    expect(FailureFingerprint.parse(fp).exactDigest).toMatch(/^sha256:/);

    const entry = FingerprintRegistryEntry.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "fp-entry-001",
      projectId: "project-fabric",
      scopeId: "scope-deps",
      groupingDigest: fp.groupingDigest,
      exactDigest: fp.exactDigest,
      category: "environment",
      gate: "integration",
      status: "new",
      observationCount: 1,
      identicalStreak: 1,
      firstSeenAt: at,
      lastSeenAt: at,
    });
    expect(entry.status).toBe("new");

    const lease = RecoveryLease.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "rcv-lease-001",
      projectId: "project-fabric",
      scopeId: "scope-deps",
      groupingDigest: fp.groupingDigest,
      action: "recover",
      holderId: "fabric-hub",
      acquiredAt: at,
      expiresAt: "2026-12-02T04:15:00.000Z",
    });
    expect(lease.revokedAt).toBeNull();

    const decision = RecoveryDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      action: "recover",
      reason: "Systemstörung",
      fingerprintId: entry.id,
      groupingDigest: fp.groupingDigest,
      identicalStreak: 1,
      skipsMandatoryGates: false,
      requiresReverification: true,
      lease,
      registryStatus: "new",
      at,
    });
    expect(decision.skipsMandatoryGates).toBe(false);
    expect(
      RecoveryDecision.safeParse({ ...decision, skipsMandatoryGates: true }).success,
    ).toBe(false);
  });
});
