import { describe, expect, it } from "vitest";
import { CompletionReport, FABRIC_SCHEMA_VERSION, FailureFingerprint, FabricLease, FabricOutboxEntry, FabricProjectPhase, FabricTaskStatus, FingerprintRegistryEntry, IntegrationCandidate, LoopShadowNote, LoopVerdictNote, MergeQueueEntry, ProjectSpec, ProvenanceManifest, ProvenanceValidation, EntireProbeResult, EntireSyncApprovedResult, QualificationProfile, RecoveryDecision, RecoveryLease, ReleaseGateVerdict, ShadowFinalizeResult } from "@ancientvoid/contracts";
import { digest, sha, projectMinimal } from "./schemas.support.ts";

describe("EPIC-P96 T96.2a: Fabric schemas — Provenance, Lease, Integration, Shadow", () => {

  it("T96.13a EntireAdapter-/ProvenanceValidation-Schemas + syncPolicy", () => {
    expect(
      EntireProbeResult.parse({
        schemaVersion: 1,
        capability: "supported",
        adapterStatus: "ready",
        entireVersion: "0.9.0",
        backend: "git-refs",
        harness: "opencode",
        detail: "ok",
      }).adapterStatus,
    ).toBe("ready");
    expect(
      EntireSyncApprovedResult.parse({
        schemaVersion: 1,
        approved: false,
        syncStatus: "local",
        detail: "local-only",
      }).approved,
    ).toBe(false);
    expect(
      ProvenanceValidation.parse({
        schemaVersion: 1,
        ok: false,
        code: "forged_ids",
        detail: "forge",
        captureStatus: "captured",
        syncStatus: "local",
        provenancePresent: false,
        profile: "required",
        syncPolicy: "local-only",
      }).code,
    ).toBe("forged_ids");
    expect(ProjectSpec.parse({ ...projectMinimal, syncPolicy: "private-required" }).syncPolicy).toBe(
      "private-required",
    );
    expect(ReleaseGateVerdict.parse({
      schemaVersion: 1,
      ok: false,
      code: "provenance_forged",
      detail: "forge",
    }).code).toBe("provenance_forged");
  });

  it("ProvenanceManifest: Konzept §11.4; captured ohne Checkpoint wird abgelehnt", () => {
    const base = {
      schemaVersion: 1,
      repoId: "repo-001",
      projectId: "project-001",
      factoryId: "authentication",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      planRevision: 4,
      contractDigest: digest(3),
      baseSha: sha(1),
      harness: { name: "opencode", version: "1.2.3" },
      entire: { version: "0.9.0", backend: "git-refs" },
      captureStatus: "captured" as const,
      syncStatus: "local" as const,
      checkpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    };
    expect(ProvenanceManifest.parse(base).captureStatus).toBe("captured");
    expect(ProvenanceManifest.safeParse({ ...base, checkpointIds: [] }).success).toBe(false);
    expect(
      ProvenanceManifest.parse({
        ...base,
        captureStatus: "not-applicable",
        syncStatus: "not-required",
        checkpointIds: [],
      }).syncStatus,
    ).toBe("not-required");
  });

  it("T96.4 FabricLease/Outbox/Phasen: Fencing und Idempotenz-Felder", () => {
    expect(FabricProjectPhase.options).toContain("executing");
    expect(FabricTaskStatus.options).toContain("leased");
    const lease = FabricLease.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "lease-task-a-1",
      projectId: "project-001",
      taskId: "task-auth-01",
      holderId: "worker-1",
      fencingToken: 1,
      acquiredAt: "2026-12-02T02:00:00.000Z",
      expiresAt: "2026-12-02T02:15:00.000Z",
    });
    expect(lease.revokedAt).toBeNull();
    expect(FabricLease.safeParse({ ...lease, fencingToken: 0 }).success).toBe(false);

    const outbox = FabricOutboxEntry.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "outbox-dispatch-1",
      projectId: "project-001",
      idempotencyKey: "task.dispatch:task-auth-01:r1:f0",
      kind: "task.dispatch",
      payload: { taskId: "task-auth-01", planRevision: 1 },
      createdAt: "2026-12-02T02:00:00.000Z",
    });
    expect(outbox.dispatchedAt).toBeNull();
    expect(outbox.completedAt).toBeNull();
    expect(
      FabricOutboxEntry.safeParse({ ...outbox, kind: "task.merge" }).success,
    ).toBe(false);
    expect(
      FabricOutboxEntry.parse({
        ...outbox,
        id: "outbox-promote-1",
        idempotencyKey: "integration.promote:project-001:sha:r1",
        kind: "integration.promote",
      }).kind,
    ).toBe("integration.promote");
  });

  it("T96.8 IntegrationCandidate/MergeQueue/CompletionReport/ReleaseGate", () => {
    const cand = IntegrationCandidate.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "cand-001",
      projectId: "project-001",
      baseSha: sha(1),
      combinedSha: sha(9),
      constituents: [
        {
          schemaVersion: FABRIC_SCHEMA_VERSION,
          taskId: "task-a",
          factoryId: "factory-a",
          candidateSha: sha(2),
        },
      ],
      planRevision: 3,
      builtAt: "2026-12-02T02:00:00.000Z",
    });
    expect(cand.combinedSha).toBe(sha(9));
    expect(IntegrationCandidate.safeParse({ ...cand, constituents: [] }).success).toBe(false);

    const entry = MergeQueueEntry.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "merge-001",
      projectId: "project-001",
      candidateId: cand.id,
      expectedBaseSha: sha(1),
      candidateSha: sha(9),
      idempotencyKey: "integration.promote:project-001:x",
      status: "queued",
      createdAt: "2026-12-02T02:00:00.000Z",
    });
    expect(entry.finalSha).toBeNull();

    expect(
      ReleaseGateVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "builder_promotion_forbidden",
        detail: "no",
      }).ok,
    ).toBe(false);

    expect(
      CompletionReport.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "report-001",
        projectId: "project-001",
        status: "completed",
        finalSha: sha(9),
        baseSha: sha(1),
        targetRef: "main",
        planRevision: 3,
        satisfiedRequirements: ["REQ-AUTH-001"],
        recordedAt: "2026-12-02T02:30:00.000Z",
      }).status,
    ).toBe("completed");
  });

  it("T96.9 Shadow: loop.verdict/loop.shadow, Qualifikation, Finalize merged:false", () => {
    const verdict = LoopVerdictNote.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      kind: "loop.verdict",
      projectId: "project-001",
      candidateSha: sha(2),
      decision: "merge",
      promotion: "shadowed",
      detail: "würde mergen",
      at: "2026-12-02T03:00:00.000Z",
    });
    expect(verdict.kind).toBe("loop.verdict");

    const shadow = LoopShadowNote.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      kind: "loop.shadow",
      projectId: "project-001",
      mergeAgreement: true,
      blockAgreement: true,
      unknownCount: 0,
      detail: "ok",
      at: "2026-12-02T03:00:00.000Z",
    });
    expect(shadow.watchComplete).toBe(true);

    expect(
      QualificationProfile.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "qual-automated",
        mode: "automated",
      }).requiredCategories.length,
    ).toBeGreaterThanOrEqual(6);

    const fin = ShadowFinalizeResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      status: "shadowed",
      merged: false,
      projectId: "project-001",
      candidateSha: sha(2),
      prUrl: null,
      verdict,
      shadow,
      at: "2026-12-02T03:00:00.000Z",
    });
    expect(fin.merged).toBe(false);
    expect(ShadowFinalizeResult.safeParse({ ...fin, merged: true }).success).toBe(false);

    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-shadow",
        projectId: "project-001",
        idempotencyKey: "shadow.finalize:project-001",
        kind: "shadow.finalize",
        createdAt: "2026-12-02T03:00:00.000Z",
      }).kind,
    ).toBe("shadow.finalize");
  });

  it("T96.10a Fingerprint v2: Registry/Lease/Decision; skipsMandatoryGates immer false", () => {
    const grouping = digest(11);
    const exact = digest(12);
    const fp = FailureFingerprint.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      exactDigest: exact,
      groupingDigest: grouping,
      category: "environment",
      gate: "integration",
      normalizedFailure: "deps cache missing",
      contractRevision: 1,
      scopeId: "scope-deps",
      projectId: "project-001",
      recordedAt: "2026-12-02T04:00:00.000Z",
    });
    expect(fp.exactDigest).toBe(exact);

    expect(
      FingerprintRegistryEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "fp-entry-001",
        projectId: "project-001",
        scopeId: "scope-deps",
        groupingDigest: grouping,
        exactDigest: exact,
        category: "environment",
        gate: "integration",
        status: "new",
        observationCount: 1,
        identicalStreak: 1,
        firstSeenAt: "2026-12-02T04:00:00.000Z",
        lastSeenAt: "2026-12-02T04:00:00.000Z",
      }).status,
    ).toBe("new");

    const lease = RecoveryLease.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "rcv-lease-001",
      projectId: "project-001",
      scopeId: "scope-deps",
      groupingDigest: grouping,
      action: "recover",
      holderId: "fabric-hub",
      acquiredAt: "2026-12-02T04:00:00.000Z",
      expiresAt: "2026-12-02T04:15:00.000Z",
    });
    expect(lease.action).toBe("recover");

    const decision = RecoveryDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      action: "recover",
      reason: "Systemstörung",
      fingerprintId: "fp-entry-001",
      groupingDigest: grouping,
      identicalStreak: 1,
      skipsMandatoryGates: false,
      requiresReverification: true,
      lease,
      registryStatus: "new",
      at: "2026-12-02T04:00:00.000Z",
    });
    expect(decision.skipsMandatoryGates).toBe(false);
    expect(
      RecoveryDecision.safeParse({ ...decision, skipsMandatoryGates: true }).success,
    ).toBe(false);

    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-recovery",
        projectId: "project-001",
        idempotencyKey: "recovery.dispatch:scope-deps",
        kind: "recovery.dispatch",
        createdAt: "2026-12-02T04:00:00.000Z",
      }).kind,
    ).toBe("recovery.dispatch");
    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-fp-notify",
        projectId: "project-001",
        idempotencyKey: "fingerprint.notify:fp-entry-001",
        kind: "fingerprint.notify",
        createdAt: "2026-12-02T04:00:00.000Z",
      }).kind,
    ).toBe("fingerprint.notify");
  });
});
