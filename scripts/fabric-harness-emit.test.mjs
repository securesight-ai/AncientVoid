import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emitFromRequest, readAttempt } from "./fabric-harness-emit.mjs";

const at = "2026-12-02T06:30:00.000Z";
const sha = (n = 1) => n.toString(16).padStart(40, "0");
const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;

function requestBody() {
  return {
    projectId: "project-001",
    factoryId: "factory-authentication-01",
    taskId: "task-auth-03",
    attemptId: "attempt-02",
    profile: "required",
    syncPolicy: "local-only",
    captureStatus: "captured",
    syncStatus: "local",
    sessionId: "sess-worker-a",
    hasCheckpointBinding: true,
    hasOracleObservation: true,
    hasLearningFeed: true,
    emittedAt: at,
    sessionCapture: {
      schemaVersion: 1,
      bindingId: "binding-session-01",
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-worker-a",
      harness: "opencode",
      workspaceId: "ws-a",
      leaseId: "lease-01",
      fencingToken: "fence-1",
      capturedAt: at,
    },
    checkpointBinding: {
      schemaVersion: 1,
      bindingId: "binding-cp-01",
      projectId: "project-001",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-worker-a",
      checkpointId: "ckpt-01",
      checkpointObjectRef: "entire:ckpt-01",
      candidateSha: sha(2),
      resolved: true,
      boundAt: at,
    },
    provenanceProposal: {
      schemaVersion: 1,
      repoId: "repo-ancientvoid",
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      planRevision: 1,
      contractDigest: digest(1),
      baseSha: sha(1),
      candidateSha: sha(2),
      harness: { name: "opencode", version: "1.0.0" },
      entire: { version: "0.13.5", backend: "git-refs" },
      sessionIds: ["sess-worker-a"],
      checkpointIds: ["ckpt-01"],
      captureStatus: "captured",
      syncStatus: "local",
    },
    oracleObservation: {
      schemaVersion: 1,
      oracleId: "oracle-compare-0058",
      oracleVersion: "1",
      requirement: "AC-P96-5",
      result: "pass",
      inputDigest: digest(2),
      contractDigest: digest(3),
      baseSha: sha(1),
      candidateSha: sha(2),
      toolchainDigest: digest(4),
      environmentDigest: digest(5),
      runnerId: "factory-oracle-local-1",
      producerRole: "verification",
      durationMs: 40,
      artifactDigest: null,
      recordedAt: at,
    },
    learningFeed: {
      schemaVersion: 1,
      source: "fabric-evidence",
      projectId: "project-001",
      generatedAt: at,
      lessons: [
        {
          schemaVersion: 1,
          id: "lesson-flake-01",
          projectId: "project-001",
          scope: "project",
          classification: "deterministic",
          cause: "Netzwerk-Timeout",
          decisions: ["Retry"],
          evidenceIds: ["evidence-01"],
          requirement: "AC-P96-10",
          before: "fail",
          after: "retry",
          authorization: "project_local",
          skipsMandatoryGates: false,
          mutatesGlobalPolicy: false,
          recordedAt: at,
        },
      ],
    },
  };
}

describe("scripts/fabric-harness-emit (REPAIR-3 Spur F)", () => {
  it("emittiert und liest Attempt-Bundle", async () => {
    const root = await mkdtemp(join(tmpdir(), "fabric-cli-"));
    const reqPath = join(root, "request.json");
    await writeFile(reqPath, JSON.stringify(requestBody()), "utf8");
    const written = await emitFromRequest(root, requestBody());
    expect(written.ok).toBe(true);
    if (!written.ok) throw new Error(written.verdict.detail);
    const read = await readAttempt(root, "attempt-02");
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error(read.detail);
    expect(read.bundle.emissions.some((e) => e.kind === "oracle_observation")).toBe(true);
    expect(read.bundle.emissions.some((e) => e.kind === "learning_feed")).toBe(true);
  });
});
