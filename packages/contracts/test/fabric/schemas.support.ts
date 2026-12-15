import { FABRIC_SCHEMA_VERSION } from "@ancientvoid/contracts";

export const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;

export const sha = (n = 1) => n.toString(16).padStart(40, "0");

export const budget = {
  maxActiveAgents: 2,
  maxRepairAttempts: 3,
  maxReplans: 2,
  maxRuntimeMinutes: 120,
};

export const projectMinimal = {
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

export const factoryMinimal = {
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

export const evidencePass = {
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
