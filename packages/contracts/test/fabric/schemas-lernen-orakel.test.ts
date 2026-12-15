import { describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricProjectView, ComparisonOracleSpec, HoldoutScenario, NegativFixture, OracleRunObservation, EvidenceProducerVerdict, QualificationE2EReport, QualificationScenarioResult } from "@ancientvoid/contracts";
import { digest, sha, budget } from "./schemas.support.ts";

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
