import { expect } from "vitest";
import { Evidence, FABRIC_SCHEMA_VERSION, ProjectSpec, type FabricCapability } from "@ancientvoid/contracts";
import { buildCombinedCandidate } from "../../../src/features/fabric/application/integration-controller.ts";

export const sha = (n = 1) => n.toString(16).padStart(40, "0");

export const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;

export const at = (sec = 0) => new Date(Date.UTC(2026, 11, 2, 4, 0, sec)).toISOString();

export const integrationCaps: FabricCapability[] = [
  "task.read",
  "integration.merge",
  "policy.read",
  "verification.run",
];

export function project(overrides: Partial<Parameters<typeof ProjectSpec.parse>[0]> = {}) {
  return ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "project-demo",
    rootIntent: "Integration demo",
    requirements: ["REQ-A-001", "REQ-B-001"],
    acceptanceCriteria: ["AC-P96-1"],
    target: { repo: "/tmp/demo", baseSha: sha(1), targetRef: "main" },
    budget: {
      maxActiveAgents: 4,
      maxRepairAttempts: 4,
      maxReplans: 2,
      maxRuntimeMinutes: 120,
      completionReserveMinutes: 10,
    },
    policyRef: "p96-v1",
    acceptanceProfile: "default",
    promotion: "auto",
    provenanceProfile: "best-effort",
    ...overrides,
  });
}

export function evidence(req: string, result: "pass" | "fail" | "stale" | "unknown", candidateSha: string, base = sha(1)) {
  return Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: `evidence-${req.toLowerCase()}-${result}`,
    requirement: req,
    oracle: "oracle-unit",
    oracleVersion: "1.0.0",
    result,
    inputDigest: digest(2),
    contractDigest: digest(3),
    baseSha: base,
    candidateSha,
    toolchainDigest: digest(4),
    environmentDigest: digest(5),
    runnerId: "runner-verifier-1",
    durationMs: 100,
    recordedAt: at(0),
  });
}

export function candidate(combined = sha(9), base = sha(1)) {
  const built = buildCombinedCandidate({
    projectId: "project-demo",
    baseSha: base,
    combinedSha: combined,
    planRevision: 3,
    constituents: [
      {
        taskId: "task-a",
        factoryId: "factory-a",
        candidateSha: sha(2),
        ownership: { write: ["src/a/**"], read: ["**"], resources: ["pkg.a"] },
      },
      {
        taskId: "task-b",
        factoryId: "factory-b",
        candidateSha: sha(3),
        ownership: { write: ["src/b/**"], read: ["**"], resources: ["pkg.b"] },
      },
    ],
    at: at(1),
    id: "cand-demo-01",
  });
  expect(built.ok).toBe(true);
  if (!built.ok) throw new Error(built.detail);
  return built.candidate;
}
