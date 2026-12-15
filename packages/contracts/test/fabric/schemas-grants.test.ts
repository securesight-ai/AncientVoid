import { describe, expect, it } from "vitest";
import { ChildGrant, FABRIC_SCHEMA_VERSION, BaseOracleVerdict, FabricIsolationDecision, FabricSpikeFinding, HarnessMatrixReport, MergeLineageAssessment, RootProjectGrant } from "@ancientvoid/contracts";
import { sha, budget } from "./schemas.support.ts";

describe("EPIC-P96 T96.2a: Fabric schemas — Grants, Isolation, Oracle", () => {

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

});
