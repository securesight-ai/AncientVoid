import { describe, expect, it } from "vitest";
import { Evidence, FactoryContract, FactoryResult, OwnershipPath, PlanPatch, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";
import { digest, sha, projectMinimal, factoryMinimal, evidencePass } from "./schemas.support.ts";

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

});
