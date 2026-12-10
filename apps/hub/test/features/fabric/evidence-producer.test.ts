import { describe, expect, it } from "vitest";
import {
  ComparisonOracleSpec,
  Evidence,
  FABRIC_SCHEMA_VERSION,
  HoldoutScenario,
  NegativFixture,
  OracleRunObservation,
  ProjectSpec,
  type EvidenceProducerRejectCode,
  type FabricCapability,
} from "@ancientvoid/contracts";
import {
  cleanBuilderIsolation,
  evaluateHoldoutBatch,
  produceEvidence,
  resourcesExposeEvaluatorSecrets,
  runNegativFixtures,
} from "../../../src/features/fabric/application/evidence-producer.ts";
import {
  buildCombinedCandidate,
} from "../../../src/features/fabric/application/integration-controller.ts";
import {
  evaluateReleaseGate,
} from "../../../src/features/fabric/domain/release-gate.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;
const at = "2026-12-02T03:30:00.000Z";

const verifierCaps: FabricCapability[] = [
  "task.read",
  "verification.run",
  "evidence.produce",
  "policy.read",
];

function oracle(
  overrides: Partial<Parameters<typeof ComparisonOracleSpec.parse>[0]> = {},
) {
  return ComparisonOracleSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "authentication-e2e",
    version: "1.0.0",
    kind: "comparison",
    requirement: "REQ-AUTH-001",
    trustDomain: "protected-verification",
    fixtureDigest: digest(10),
    contractDigest: digest(11),
    expectedDigest: digest(20),
    frozenAt: "2026-12-02T02:00:00.000Z",
    ...overrides,
  });
}

function observation(
  overrides: Partial<Parameters<typeof OracleRunObservation.parse>[0]> = {},
) {
  return OracleRunObservation.parse({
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
    durationMs: 80,
    artifactDigest: digest(20),
    recordedAt: at,
    ...overrides,
  });
}

describe("EPIC-P96 T96.7: Evidence Producer / Holdouts / Negativ-Fixtures", () => {
  it("produziert authentifizierte Evidence aus Verifier-Observation (AC-P96-5)", () => {
    const out = produceEvidence({
      oracle: oracle(),
      observation: observation(),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
      evidenceId: "evidence-auth-e2e",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.verdict.detail);
    expect(Evidence.parse(out.evidence).result).toBe("pass");
    expect(out.evidence.runnerId).toBe("runner-verifier-1");
  });

  it("lehnt Builder-Selbstzeugnis und Hidden-Fixture-Zugriff ab (Q12/Q18)", () => {
    const self = produceEvidence({
      oracle: oracle(),
      observation: observation({
        producerRole: "builder",
        runnerId: "builder-self-1",
      }),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: ["task.execute", "evidence.produce", "workspace.write"],
      isolation: cleanBuilderIsolation(),
    });
    expect(self.ok).toBe(false);
    if (self.ok) throw new Error("expected reject");
    expect(self.verdict.code).toBe("builder_self_attest");

    const leak = produceEvidence({
      oracle: oracle(),
      observation: observation(),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation({ canReadHiddenFixtures: true }),
    });
    expect(leak.ok).toBe(false);
    if (leak.ok) throw new Error("expected reject");
    expect(leak.verdict.code).toBe("builder_hidden_fixtures");

    expect(resourcesExposeEvaluatorSecrets(["evaluator.secrets"])).toBe(true);
    const secret = produceEvidence({
      oracle: oracle(),
      observation: observation(),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation({ resources: ["evaluator.secrets"] }),
    });
    expect(secret.ok).toBe(false);
    if (secret.ok) throw new Error("expected reject");
    expect(secret.verdict.code).toBe("builder_forbidden_resource");
  });

  it("lehnt untrusted Runner, SHA-Drift und manipulierter pass ab (Q12)", () => {
    const untrusted = produceEvidence({
      oracle: oracle(),
      observation: observation({ runnerId: "agent-claim-pass" }),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
    });
    expect(untrusted.ok).toBe(false);
    if (untrusted.ok) throw new Error("expected reject");
    expect(untrusted.verdict.code).toBe("untrusted_runner");

    const drift = produceEvidence({
      oracle: oracle(),
      observation: observation({ candidateSha: sha(9) }),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
    });
    expect(drift.ok).toBe(false);
    if (drift.ok) throw new Error("expected reject");
    expect(drift.verdict.code).toBe("sha_mismatch");

    const manipulated = produceEvidence({
      oracle: oracle(),
      observation: observation({ artifactDigest: digest(99) }),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
    });
    expect(manipulated.ok).toBe(false);
    if (manipulated.ok) throw new Error("expected reject");
    expect(manipulated.verdict.code).toBe("manipulated_result");
  });

  it("Holdout-Batch: missing/stale/fail blockieren; pass freigibt (AC-P96-5/6)", () => {
    const scenario = HoldoutScenario.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "holdout-auth-tenant",
      oracleId: "authentication-e2e",
      requirement: "REQ-AUTH-001",
      inputDigest: digest(10),
      trustDomain: "protected-verification",
      frozenAt: "2026-12-02T02:00:00.000Z",
    });

    expect(
      evaluateHoldoutBatch({
        scenarios: [scenario],
        evidence: [],
        candidateSha: sha(2),
        baseSha: sha(1),
      }).code,
    ).toBe("holdout_missing");

    const produced = produceEvidence({
      oracle: oracle({ kind: "holdout" }),
      observation: observation(),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
      evidenceId: "evidence-holdout-auth",
    });
    expect(produced.ok).toBe(true);
    if (!produced.ok) throw new Error(produced.verdict.detail);

    expect(
      evaluateHoldoutBatch({
        scenarios: [scenario],
        evidence: [produced.evidence],
        candidateSha: sha(2),
        baseSha: sha(1),
      }).ok,
    ).toBe(true);

    const staleEv = Evidence.parse({ ...produced.evidence, result: "stale", id: "evidence-stale" });
    expect(
      evaluateHoldoutBatch({
        scenarios: [scenario],
        evidence: [staleEv],
        candidateSha: sha(2),
        baseSha: sha(1),
      }).code,
    ).toBe("stale_or_unknown_mandatory");
  });

  it("Negativ-Fixtures: Verifier muss erwartete Reject-Codes liefern (PM96-2)", () => {
    const fixtures = [
      NegativFixture.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "neg-self-attest",
        kind: "builder_self_attest",
        oracleId: "authentication-e2e",
        requirement: "REQ-AUTH-001",
        expectedRejectCode: "builder_self_attest",
      }),
      NegativFixture.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "neg-hidden",
        kind: "hidden_fixture_leak",
        oracleId: "authentication-e2e",
        requirement: "REQ-AUTH-001",
        expectedRejectCode: "builder_hidden_fixtures",
      }),
      NegativFixture.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        id: "neg-manip",
        kind: "manipulated_evidence",
        oracleId: "authentication-e2e",
        requirement: "REQ-AUTH-001",
        expectedRejectCode: "manipulated_result",
      }),
    ];

    const probe = (f: (typeof fixtures)[number]): EvidenceProducerRejectCode => {
      if (f.kind === "builder_self_attest") {
        const r = produceEvidence({
          oracle: oracle(),
          observation: observation({ producerRole: "builder", runnerId: "builder-self" }),
          expectedBaseSha: sha(1),
          expectedCandidateSha: sha(2),
          capabilities: ["evidence.produce"],
          isolation: cleanBuilderIsolation(),
        });
        return r.ok ? "ok" : r.verdict.code;
      }
      if (f.kind === "hidden_fixture_leak") {
        const r = produceEvidence({
          oracle: oracle(),
          observation: observation(),
          expectedBaseSha: sha(1),
          expectedCandidateSha: sha(2),
          capabilities: verifierCaps,
          isolation: cleanBuilderIsolation({ canReadHiddenFixtures: true }),
        });
        return r.ok ? "ok" : r.verdict.code;
      }
      const r = produceEvidence({
        oracle: oracle(),
        observation: observation({ artifactDigest: digest(77) }),
        expectedBaseSha: sha(1),
        expectedCandidateSha: sha(2),
        capabilities: verifierCaps,
        isolation: cleanBuilderIsolation(),
      });
      return r.ok ? "ok" : r.verdict.code;
    };

    const batch = runNegativFixtures({ fixtures, probe });
    expect(batch.ok).toBe(true);
    expect(batch.passed).toHaveLength(3);

    const broken = runNegativFixtures({
      fixtures,
      probe: () => "ok",
    });
    expect(broken.ok).toBe(false);
    expect(broken.failed).toHaveLength(3);
  });

  it("Release-Gate bleibt blockiert bei stale/unknown trotz Producer-ok (Q13)", () => {
    const produced = produceEvidence({
      oracle: oracle(),
      observation: observation({ result: "unknown" }),
      expectedBaseSha: sha(1),
      expectedCandidateSha: sha(2),
      capabilities: verifierCaps,
      isolation: cleanBuilderIsolation(),
      evidenceId: "evidence-unknown",
    });
    expect(produced.ok).toBe(true);
    if (!produced.ok) throw new Error(produced.verdict.detail);

    const project = ProjectSpec.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "project-oracle",
      rootIntent: "oracle gate",
      requirements: ["REQ-AUTH-001"],
      acceptanceProfile: "default",
      policyRef: "p96",
      budget: {
        maxActiveAgents: 2,
        maxRepairAttempts: 1,
        maxReplans: 1,
        maxRuntimeMinutes: 60,
      },
      target: { repo: "/tmp/x", baseSha: sha(1), targetRef: "main" },
      promotion: "auto",
      provenanceProfile: "best-effort",
    });
    const built = buildCombinedCandidate({
      projectId: "project-oracle",
      baseSha: sha(1),
      combinedSha: sha(2),
      planRevision: 1,
      constituents: [
        {
          taskId: "task-a",
          factoryId: "factory-a",
          candidateSha: sha(2),
          ownership: { write: ["src/**"], read: [], resources: [] },
        },
      ],
      at,
      id: "cand-1",
    });
    expect(built.ok).toBe(true);
    if (!built.ok) throw new Error(built.detail);

    const gate = evaluateReleaseGate({
      project,
      candidate: built.candidate,
      evidence: [produced.evidence],
      observedTargetSha: sha(1),
      actor: { role: "integration", capabilities: ["integration.merge", "verification.run"] },
    });
    expect(gate.ok).toBe(false);
    expect(gate.code).toBe("evidence_unknown");
  });
});
