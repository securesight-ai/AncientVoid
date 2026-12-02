import { describe, expect, it } from "vitest";
import {
  ChildGrant,
  CompletionReport,
  Evidence,
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  FactoryResult,
  FailureFingerprint,
  FabricLease,
  FabricOutboxEntry,
  FabricProjectPhase,
  FabricProjectView,
  FabricTaskStatus,
  FingerprintRegistryEntry,
  IntegrationCandidate,
  LoopShadowNote,
  LoopVerdictNote,
  MergeQueueEntry,
  OwnershipPath,
  PlanPatch,
  ProjectSpec,
  ProvenanceManifest,
  ProvenanceValidation,
  EntireProbeResult,
  EntireSyncApprovedResult,
  BaseOracleVerdict,
  ComparisonOracleSpec,
  FabricIsolationDecision,
  FabricSpikeFinding,
  HarnessMatrixReport,
  HoldoutScenario,
  MergeLineageAssessment,
  NegativFixture,
  OracleRunObservation,
  EvidenceProducerVerdict,
  QualificationProfile,
  RecoveryDecision,
  RecoveryLease,
  ReleaseGateVerdict,
  RootProjectGrant,
  ShadowFinalizeResult,
  TaskSpec,
  LearningLesson,
  LearningCurateFeed,
  LearningApplyVerdict,
  SessionCaptureBinding,
  CheckpointBinding,
  HookEgressVerdict,
  HubHarnessManifest,
  QualificationE2EReport,
  QualificationScenarioResult,
  FactoryHarnessBundle,
  FactoryHarnessEmission,
  SessionCaptureVerdict,
} from "@ancientvoid/contracts";

const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;
const sha = (n = 1) => n.toString(16).padStart(40, "0");

const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 120,
};

const projectMinimal = {
  schemaVersion: FABRIC_SCHEMA_VERSION,
  id: "project-001",
  rootIntent: "Build authenticated local LLM admin app",
  requirements: ["REQ-AUTH-001", "REQ-API-001"],
  target: {
    repo: "/srv/repos/demo",
    baseSha: sha(1),
    targetRef: "main",
  },
  budget,
  policyRef: "project-policy-v1",
  acceptanceProfile: "default-e2e",
};

const factoryMinimal = {
  schemaVersion: FABRIC_SCHEMA_VERSION,
  id: "factory-authentication-01",
  blueprint: "backend" as const,
  projectId: "project-001",
  revision: 1,
  objective: "Implement authentication and session management.",
  requirements: ["REQ-AUTH-001", "REQ-AUTH-002"],
  ownership: {
    write: ["src/auth/**", "tests/auth/**"],
    read: ["contracts/**", "src/shared/**"],
    resources: ["api.authentication", "database.sessions"],
  },
  dependencies: ["architecture-baseline", "database-contract"],
  deliverables: ["implementation", "unit-tests", "verification-evidence"],
  verification: { required: ["unit-tests", "contract-tests", "security-checks"] },
  budget,
  policyRef: "project-policy-v1",
};

const evidencePass = {
  schemaVersion: FABRIC_SCHEMA_VERSION,
  id: "evidence-auth-001",
  requirement: "REQ-AUTH-001",
  oracle: "authentication-e2e",
  oracleVersion: "1.0.0",
  result: "pass" as const,
  inputDigest: digest(2),
  contractDigest: digest(3),
  baseSha: sha(1),
  candidateSha: sha(2),
  toolchainDigest: digest(4),
  environmentDigest: digest(5),
  runnerId: "runner-verifier-1",
  durationMs: 1_200,
  recordedAt: "2026-12-02T01:00:00.000Z",
};

describe("EPIC-P96 T96.2a: Fabric schemas (ADR-0143) — Consumer", () => {
  it("ProjectSpec: nimmt Konzept-Minimalform an und füllt Defaults", () => {
    const parsed = ProjectSpec.parse(projectMinimal);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.promotion).toBe("ask");
    expect(parsed.qualification).toBe("automated");
    expect(parsed.provenanceProfile).toBe("required");
    expect(parsed.syncPolicy).toBe("local-only");
    expect(parsed.riskProfile).toBe("medium");
    expect(parsed.budget.completionReserveMinutes).toBe(0);
    expect(parsed.target.environment).toBe("local");
  });

  it("ProjectSpec: lehnt unbekannte schemaVersion, leere REQ und falsche ID-Präfixe ab", () => {
    expect(ProjectSpec.safeParse({ ...projectMinimal, schemaVersion: 2 }).success).toBe(false);
    expect(ProjectSpec.safeParse({ ...projectMinimal, requirements: [] }).success).toBe(false);
    expect(ProjectSpec.safeParse({ ...projectMinimal, requirements: ["AC-P96-1"] }).success).toBe(false);
    expect(ProjectSpec.safeParse({ ...projectMinimal, acceptanceCriteria: ["REQ-X-1"] }).success).toBe(false);
    expect(ProjectSpec.safeParse({ ...projectMinimal, extra: true }).success).toBe(false);
  });

  it("FactoryContract: Konzeptbeispiel §4.1 parsebar; Selbstabhängigkeit und doppelte REQ failen laut", () => {
    expect(FactoryContract.parse(factoryMinimal).id).toBe("factory-authentication-01");
    expect(
      FactoryContract.safeParse({
        ...factoryMinimal,
        dependencies: ["factory-authentication-01"],
      }).success,
    ).toBe(false);
    expect(
      FactoryContract.safeParse({
        ...factoryMinimal,
        requirements: ["REQ-AUTH-001", "REQ-AUTH-001"],
      }).success,
    ).toBe(false);
  });

  it("OwnershipPath: erlaubt /** und relative Segmente, lehnt Traversal ab", () => {
    expect(OwnershipPath.safeParse("src/auth/**").success).toBe(true);
    expect(OwnershipPath.safeParse("contracts/**").success).toBe(true);
    expect(OwnershipPath.safeParse("../secret").success).toBe(false);
    expect(OwnershipPath.safeParse("/etc/passwd").success).toBe(false);
  });

  it("TaskSpec: hängt an Factory/Projekt und Planrevision", () => {
    const task = TaskSpec.parse({
      schemaVersion: 1,
      id: "task-auth-03",
      factoryId: "factory-authentication-01",
      projectId: "project-001",
      planRevision: 4,
      objective: "Session cookie hardening",
      requirements: ["REQ-AUTH-002"],
      dependsOn: ["task-auth-01"],
    });
    expect(task.planRevision).toBe(4);
    expect(TaskSpec.safeParse({ ...task, dependsOn: ["task-auth-03"] }).success).toBe(false);
  });

  it("PlanPatch: factory.split wie Konzept §5; preserveRequirements ist Pflicht-true", () => {
    const patch = PlanPatch.parse({
      schemaVersion: 1,
      type: "factory.split",
      expectedPlanRevision: 4,
      factoryId: "backend",
      reason: "Authentication complexity exceeds budget",
      newFactories: ["authentication", "model-management"],
      preserveRequirements: true,
    });
    expect(patch.type).toBe("factory.split");
    expect(
      PlanPatch.safeParse({
        schemaVersion: 1,
        type: "factory.split",
        expectedPlanRevision: 4,
        factoryId: "backend",
        reason: "x",
        newFactories: ["authentication", "model-management"],
        preserveRequirements: false,
      }).success,
    ).toBe(false);
  });

  it("PlanPatch: add/merge/reassign/task.* diskriminieren über type", () => {
    expect(
      PlanPatch.safeParse({
        schemaVersion: 1,
        type: "factory.add",
        expectedPlanRevision: 0,
        reason: "new package",
        factory: {
          id: "frontend",
          blueprint: "frontend",
          objective: "UI shell",
          requirements: ["REQ-UI-001"],
        },
      }).success,
    ).toBe(true);
    expect(
      PlanPatch.safeParse({
        schemaVersion: 1,
        type: "factory.merge",
        expectedPlanRevision: 2,
        reason: "collapse",
        factoryIds: ["a", "b"],
        intoFactoryId: "a",
        preserveRequirements: true,
      }).success,
    ).toBe(true);
    expect(
      PlanPatch.safeParse({
        schemaVersion: 1,
        type: "task.add",
        expectedPlanRevision: 1,
        reason: "follow-up",
        factoryId: "backend",
        task: { id: "task-x", objective: "x", requirements: ["REQ-X-001"] },
      }).success,
    ).toBe(true);
    expect(PlanPatch.safeParse({ schemaVersion: 1, type: "factory.unknown", expectedPlanRevision: 0, reason: "x" }).success).toBe(
      false,
    );
  });

  it("Evidence: Runner-Felder Pflicht; stale/unknown sind eigene Resultate, kein pass", () => {
    expect(Evidence.parse(evidencePass).result).toBe("pass");
    expect(Evidence.parse({ ...evidencePass, result: "stale" }).result).toBe("stale");
    expect(Evidence.parse({ ...evidencePass, result: "unknown" }).result).toBe("unknown");
    expect(Evidence.safeParse({ ...evidencePass, candidateSha: "abc" }).success).toBe(false);
    expect(Evidence.safeParse({ factoryId: "authentication", status: "verified", evidence: [{ requirement: "REQ-AUTH-001", result: "pass" }] }).success).toBe(
      false,
    );
  });

  it("FactoryResult: verified verlangt candidateSha und nur pass-Evidence (AC-P96-5 Form)", () => {
    const ok = FactoryResult.parse({
      schemaVersion: 1,
      factoryId: "authentication",
      projectId: "project-001",
      planRevision: 4,
      contractDigest: digest(3),
      status: "verified",
      candidateSha: sha(2),
      evidence: [evidencePass],
    });
    expect(ok.status).toBe("verified");

    expect(
      FactoryResult.safeParse({
        schemaVersion: 1,
        factoryId: "authentication",
        projectId: "project-001",
        planRevision: 4,
        contractDigest: digest(3),
        status: "verified",
        candidateSha: sha(2),
        evidence: [{ ...evidencePass, result: "stale" }],
      }).success,
    ).toBe(false);

    expect(
      FactoryResult.safeParse({
        schemaVersion: 1,
        factoryId: "authentication",
        projectId: "project-001",
        planRevision: 4,
        contractDigest: digest(3),
        status: "verified",
        evidence: [],
        evidenceDigests: [],
      }).success,
    ).toBe(false);

    expect(
      FactoryResult.parse({
        schemaVersion: 1,
        factoryId: "authentication",
        projectId: "project-001",
        planRevision: 4,
        contractDigest: digest(3),
        status: "blocked",
      }).status,
    ).toBe("blocked");
  });

  it("RootProjectGrant/ChildGrant: Builder ohne Merge-Capability (T96.3)", () => {
    const root = RootProjectGrant.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "grant-root-001",
      projectId: "project-001",
      role: "root",
      capabilities: ["task.execute", "integration.merge", "policy.read"],
      ownership: { write: ["**"], read: ["**"], resources: [] },
      budget,
      target: { repo: "/srv/repos/demo", targetRef: "main", baseSha: sha(1) },
      policyRef: "project-policy-v1",
      issuedAt: "2026-12-02T01:00:00.000Z",
      revokedAt: null,
    });
    expect(root.role).toBe("root");
    expect(
      ChildGrant.safeParse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "grant-child-001",
        parentGrantId: root.id,
        projectId: "project-001",
        factoryId: "factory-authentication-01",
        taskId: null,
        role: "builder",
        capabilities: ["task.execute", "integration.merge"],
        ownership: { write: ["src/auth/**"], read: ["contracts/**"], resources: [] },
        budget: { ...budget, completionReserveMinutes: 0 },
        target: { repo: "/srv/repos/demo", targetRef: "main" },
        policyRef: "project-policy-v1",
        contractRevision: 1,
        issuedAt: "2026-12-02T01:00:00.000Z",
        revokedAt: null,
      }).success,
    ).toBe(false);
    expect(
      ChildGrant.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "grant-child-001",
        parentGrantId: root.id,
        projectId: "project-001",
        factoryId: "factory-authentication-01",
        role: "builder",
        capabilities: ["task.execute", "workspace.write"],
        ownership: { write: ["src/auth/**"], read: ["contracts/**"], resources: [] },
        budget: { ...budget, completionReserveMinutes: 0 },
        target: { repo: "/srv/repos/demo", targetRef: "main" },
        policyRef: "project-policy-v1",
        contractRevision: 1,
        issuedAt: "2026-12-02T01:00:00.000Z",
      }).role,
    ).toBe("builder");
  });

  it("T96.6 Isolation-/BaseOracle-/Merge-/Harness-Schemas", () => {
    expect(
      FabricIsolationDecision.parse({
        schemaVersion: 1,
        mode: "disposable_clone",
        reason: "shared_git_admin",
        sharedGitAdminAccess: true,
        sandboxClaimed: false,
        builderCanReachSiblingWorkspaces: true,
        detail: "shared gitdir",
      }).mode,
    ).toBe("disposable_clone");
    expect(
      BaseOracleVerdict.parse({
        schemaVersion: 1,
        ok: false,
        code: "setup_failure_not_valid_red",
        kind: "bugfix_baseline",
        baseSha: sha(1),
        candidateSha: sha(2),
        detail: "setup",
      }).code,
    ).toBe("setup_failure_not_valid_red");
    expect(
      MergeLineageAssessment.parse({
        schemaVersion: 1,
        strategy: "merge_commit",
        lineagePreserved: true,
        requiresExplicitMapping: false,
        parentCount: 2,
        detail: "ok",
      }).strategy,
    ).toBe("merge_commit");
    expect(
      HarnessMatrixReport.parse({
        schemaVersion: 1,
        id: "spike-harness-matrix",
        entireVersion: "0.13.5",
        backend: "git-refs",
        pinnedAt: "2026-12-02T03:00:00.000Z",
        rows: [
          {
            schemaVersion: 1,
            harness: "opencode",
            capability: "supported",
            headlessOk: true,
            worktreeOk: true,
            captureOk: true,
            notes: "ok",
          },
        ],
        detail: "spike",
      }).entireVersion,
    ).toBe("0.13.5");
    expect(
      FabricSpikeFinding.parse({
        schemaVersion: 1,
        topic: "isolation",
        decision: "disposable_clone",
        evidence: "fixture",
        realMergesPerformed: false,
      }).realMergesPerformed,
    ).toBe(false);
  });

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

describe("EPIC-P96 T96.10b: LearningLesson / CurateFeed (AC-P96-10)", () => {
  it("LearningLesson: Evidence-Bezug, kein Gate-Waiver, keine globale Auto-Mutation", () => {
    const lesson = LearningLesson.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "learn-auth-cookie",
      projectId: "project-001",
      scope: "factory",
      classification: "deterministic",
      cause: "login redirect missing session cookie",
      decisions: ["recovery:repair"],
      evidenceIds: ["evidence-auth-fail", "evidence-auth-fail-2"],
      requirement: "REQ-AUTH-001",
      before: "failure@e2e",
      after: "recovery:repair; reverification=true",
      ruleSuggestion: "assert session cookie after login",
      authorization: "project_local",
      skipsMandatoryGates: false,
      mutatesGlobalPolicy: false,
      recordedAt: "2026-12-02T04:00:00.000Z",
    });
    expect(lesson.evidenceIds).toHaveLength(2);
    expect(
      LearningLesson.safeParse({ ...lesson, skipsMandatoryGates: true }).success,
    ).toBe(false);
    expect(
      LearningLesson.safeParse({ ...lesson, mutatesGlobalPolicy: true }).success,
    ).toBe(false);
    expect(
      LearningLesson.safeParse({
        ...lesson,
        scope: "global",
        authorization: "project_local",
      }).success,
    ).toBe(false);

    const feed = LearningCurateFeed.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      source: "fabric-evidence",
      projectId: "project-001",
      lessons: [lesson],
      generatedAt: "2026-12-02T04:00:00.000Z",
    });
    expect(feed.source).toBe("fabric-evidence");

    expect(
      LearningApplyVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "rejected_global_auto",
        lessonId: "learn-global",
        detail: "globale Regel nur mit human_authorized",
        mutatesGlobalPolicy: false,
        proposalOnly: true,
      }).code,
    ).toBe("rejected_global_auto");

    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-learn",
        projectId: "project-001",
        idempotencyKey: "learning.emit:learn-auth-cookie",
        kind: "learning.emit",
        createdAt: "2026-12-02T04:00:00.000Z",
      }).kind,
    ).toBe("learning.emit");
  });
});

describe("EPIC-P96 T96.13b: Harness-Hooks / Capture / Manifest (AC-P96-12/13)", () => {
  it("SessionCaptureBinding + CheckpointBinding + EgressVerdict", () => {
    const session = SessionCaptureBinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      bindingId: "scb-attempt-02-sess-a",
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-a",
      harness: "opencode",
      workspaceId: "ws-a",
      leaseId: "lease-01",
      fencingToken: "fence-1",
      capturedAt: "2026-12-02T05:00:00.000Z",
    });
    expect(session.harness).toBe("opencode");

    const ckpt = CheckpointBinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      bindingId: "ckb-attempt-02-ckpt",
      projectId: "project-001",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-a",
      checkpointId: "ckpt-001",
      resolved: true,
      boundAt: "2026-12-02T05:00:00.000Z",
    });
    expect(ckpt.resolved).toBe(true);

    expect(
      HookEgressVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "egress_blocked",
        channel: "cloud_sync",
        detail: "gesperrt",
      }).ok,
    ).toBe(false);

    expect(
      SessionCaptureVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "capture_required_missing",
        detail: "required fehlt",
        recoverySuggested: true,
      }).recoverySuggested,
    ).toBe(true);
  });

  it("HubHarnessManifest + FactoryHarnessBundle + Outbox capture.emit/harness.qualify", () => {
    const manifest = HubHarnessManifest.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "hub-harness-manifest",
      entireVersion: "0.13.5",
      backend: "git-refs",
      adapters: [
        {
          schemaVersion: FABRIC_SCHEMA_VERSION,
          harness: "opencode",
          capability: "supported",
          adapterVersion: "fabric-1",
          entireVersion: "0.13.5",
          backend: "git-refs",
          headlessOk: true,
          worktreeOk: true,
          captureOk: true,
          qualifiedAt: "2026-12-02T05:00:00.000Z",
        },
      ],
      updatedAt: "2026-12-02T05:00:00.000Z",
      detail: "qualified",
    });
    expect(manifest.adapters).toHaveLength(1);

    const emission = FactoryHarnessEmission.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      kind: "session_capture",
      relativePath: ".factory/evidence/fabric/attempt-02/session-capture.json",
      attemptId: "attempt-02",
      sessionId: "sess-a",
      emittedAt: "2026-12-02T05:00:00.000Z",
    });
    expect(
      FactoryHarnessEmission.safeParse({
        ...emission,
        relativePath: "../secret.json",
      }).success,
    ).toBe(false);

    expect(
      FactoryHarnessBundle.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        projectId: "project-001",
        factoryId: "factory-authentication-01",
        taskId: "task-auth-03",
        attemptId: "attempt-02",
        profile: "required",
        syncPolicy: "local-only",
        captureStatus: "captured",
        syncStatus: "local",
        emissions: [emission],
        detail: "ok",
      }).emissions,
    ).toHaveLength(1);

    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-capture",
        projectId: "project-001",
        idempotencyKey: "capture.emit:attempt-02",
        kind: "capture.emit",
        createdAt: "2026-12-02T05:00:00.000Z",
      }).kind,
    ).toBe("capture.emit");
    expect(
      FabricOutboxEntry.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "outbox-qualify",
        projectId: "project-001",
        idempotencyKey: "harness.qualify:opencode",
        kind: "harness.qualify",
        createdAt: "2026-12-02T05:00:00.000Z",
      }).kind,
    ).toBe("harness.qualify");
  });
});

describe("EPIC-P96 T96.7: Oracle / Holdout / Negativ-Fixture schemas (0058-Rand)", () => {
  const oracleMinimal = {
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "authentication-e2e",
    version: "1.0.0",
    kind: "comparison" as const,
    requirement: "REQ-AUTH-001",
    trustDomain: "protected-verification" as const,
    fixtureDigest: digest(10),
    contractDigest: digest(11),
    frozenAt: "2026-12-02T02:00:00.000Z",
  };

  it("ComparisonOracleSpec: Holdout/Comparison brauchen protected-verification", () => {
    expect(ComparisonOracleSpec.parse(oracleMinimal).sisterPlanRef).toBe(
      "factory-0058-comparison-oracle",
    );
    expect(
      ComparisonOracleSpec.safeParse({
        ...oracleMinimal,
        trustDomain: "builder-workspace",
      }).success,
    ).toBe(false);
    expect(
      ComparisonOracleSpec.safeParse({
        ...oracleMinimal,
        kind: "llm-grader",
        rubricDigest: null,
      }).success,
    ).toBe(false);
    expect(
      ComparisonOracleSpec.parse({
        ...oracleMinimal,
        kind: "llm-grader",
        rubricDigest: digest(12),
      }).rubricDigest,
    ).toBe(digest(12));
  });

  it("HoldoutScenario + NegativFixture + OracleRunObservation + Verdict parsebar", () => {
    expect(
      HoldoutScenario.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "holdout-auth-tenant",
        oracleId: "authentication-e2e",
        requirement: "REQ-AUTH-001",
        inputDigest: digest(10),
        trustDomain: "protected-verification",
        frozenAt: "2026-12-02T02:00:00.000Z",
      }).mandatory,
    ).toBe(true);

    expect(
      NegativFixture.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "neg-builder-self",
        kind: "builder_self_attest",
        oracleId: "authentication-e2e",
        requirement: "REQ-AUTH-001",
        expectedRejectCode: "builder_self_attest",
      }).kind,
    ).toBe("builder_self_attest");

    const obs = OracleRunObservation.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      oracleId: "authentication-e2e",
      oracleVersion: "1.0.0",
      requirement: "REQ-AUTH-001",
      result: "pass",
      inputDigest: digest(10),
      contractDigest: digest(11),
      baseSha: sha(1),
      candidateSha: sha(2),
      toolchainDigest: digest(4),
      environmentDigest: digest(5),
      runnerId: "runner-verifier-1",
      producerRole: "verification",
      durationMs: 50,
      recordedAt: "2026-12-02T03:00:00.000Z",
    });
    expect(obs.producerRole).toBe("verification");

    expect(
      EvidenceProducerVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: true,
        code: "ok",
        detail: "ok",
      }).evidenceId,
    ).toBeNull();
  });
});

describe("EPIC-P96 T96.11: FabricProjectView schema (AC-P96-11)", () => {
  it("akzeptiert volle Observability-Projektion inkl. Capture/Sync", () => {
    const view = FabricProjectView.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      projectId: "project-001",
      rootIntent: "Observability",
      phase: "executing",
      planRevision: 1,
      topology: "fabric",
      paused: false,
      pausedAt: null,
      cancelledAt: null,
      updatedAt: "2026-12-02T04:00:00.000Z",
      readyTaskIds: [],
      readyFactoryIds: [],
      dag: [
        {
          id: "factory-authentication-01",
          kind: "factory",
          status: "ready",
          dependsOn: [],
          factoryId: null,
          requirements: ["REQ-AUTH-001"],
        },
      ],
      budget: {
        root: budget,
        remainingSpendable: { ...budget, completionReserveMinutes: 0 },
        remainingReserveMinutes: 0,
        activeReservations: 0,
      },
      evidence: { counts: { total: 0, pass: 0, fail: 0, stale: 0, unknown: 0 }, entries: [] },
      blockers: [],
      captureSync: {
        captureStatus: "not-applicable",
        syncStatus: "not-required",
        entireAdapter: "deferred",
        note: "T96.13a",
      },
      completion: { status: "none", reportId: null, humanInterventions: 0, estimatedCostMinutes: null },
      factoryStatuses: {},
      taskStatuses: {},
    });
    expect(view.topology).toBe("fabric");
    expect(view.captureSync.entireAdapter).toBe("deferred");
  });

  it("T96.12 Qualifikations-E2E: Scenario/Report mit SHA/REQ/Kosten", () => {
    const scenario = QualificationScenarioResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "scn-greenfield-3",
      kind: "greenfield",
      topology: "fabric-2",
      status: "completed",
      baseSha: sha(1),
      finalSha: sha(9),
      planRevision: 1,
      satisfiedRequirements: ["REQ-P1-001", "REQ-P2-001", "REQ-P3-001"],
      blockedRequirements: [],
      coveredAc: ["AC-P96-1"],
      coveredQ: ["Q01"],
      costs: {
        schemaVersion: FABRIC_SCHEMA_VERSION,
        wallClockTicks: 4,
        criticalPathTicks: 2,
        budgetMinutesUsed: 4,
        estimatedTokens: 3000,
        humanInterventions: 0,
        maxWorkers: 2,
        packageCount: 3,
      },
      note: "fixture",
      recordedAt: "2026-12-02T05:00:00.000Z",
    });
    expect(scenario.finalSha).toBe(sha(9));
    expect(scenario.costs.packageCount).toBe(3);

    const report = QualificationE2EReport.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "qual-e2e-p96",
      projectLabel: "T96.12",
      worktreeBaseSha: sha(96),
      scenarios: [scenario],
      coveredAc: ["AC-P96-1"],
      coveredQ: ["Q01"],
      ok: true,
      seed: 12,
      recordedAt: "2026-12-02T05:01:00.000Z",
      note: "ok",
    });
    expect(report.ok).toBe(true);
    expect(report.worktreeBaseSha).toMatch(/^[0-9a-f]{40}$/);
  });
});
