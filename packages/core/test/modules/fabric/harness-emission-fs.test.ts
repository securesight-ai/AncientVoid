import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CheckpointBinding,
  LearningCurateFeed,
  OracleRunObservation,
  ProvenanceManifest,
  SessionCaptureBinding,
} from "@ancientvoid/contracts";
import {
  fabricEvidenceAttemptDir,
  readFactoryHarnessFiles,
  writeFactoryHarnessFiles,
} from "../../../../../apps/hub/src/features/fabric/infrastructure/harness-emission-fs.ts";

const at = "2026-12-02T06:00:00.000Z";
const sha = (n = 1) => n.toString(16).padStart(40, "0");
const digest = (n = 1) => `sha256:${n.toString(16).padStart(64, "0")}`;

function basePayloads() {
  const sessionCapture = SessionCaptureBinding.parse({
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
  });
  const checkpointBinding = CheckpointBinding.parse({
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
  });
  const provenanceProposal = ProvenanceManifest.parse({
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
  });
  const oracleObservation = OracleRunObservation.parse({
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
    durationMs: 120,
    artifactDigest: null,
    recordedAt: at,
  });
  const learningFeed = LearningCurateFeed.parse({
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
        cause: "Netzwerk-Timeout im Orakel",
        decisions: ["Retry einmal"],
        evidenceIds: ["evidence-01"],
        requirement: "AC-P96-10",
        before: "Fail ohne Retry",
        after: "ein Retry, dann Block",
        authorization: "project_local",
        skipsMandatoryGates: false,
        mutatesGlobalPolicy: false,
        recordedAt: at,
      },
    ],
  });
  return {
    sessionCapture,
    checkpointBinding,
    provenanceProposal,
    oracleObservation,
    learningFeed,
  };
}

describe("EPIC-P96 REPAIR-3: Factory Harness FS-Emission (T96.7/10b/13b)", () => {
  it("schreibt Capture+Oracle+Learning und Hub liest Roundtrip (Q24/Q25)", async () => {
    const root = await mkdtemp(join(tmpdir(), "fabric-emit-"));
    const payloads = basePayloads();
    const written = await writeFactoryHarnessFiles({
      projectRoot: root,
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
      ...payloads,
    });
    expect(written.ok).toBe(true);
    if (!written.ok) throw new Error(written.verdict.detail);
    expect(written.written.some((p) => p.endsWith("session-capture.json"))).toBe(true);
    expect(written.written.some((p) => p.endsWith("oracle-observation.json"))).toBe(true);
    expect(written.written.some((p) => p.endsWith("learning-feed.json"))).toBe(true);
    expect(written.written.some((p) => p.endsWith("bundle.json"))).toBe(true);

    const disk = await readFile(
      join(root, fabricEvidenceAttemptDir("attempt-02"), "session-capture.json"),
      "utf8",
    );
    expect(JSON.parse(disk).sessionId).toBe("sess-worker-a");

    const read = await readFactoryHarnessFiles(root, "attempt-02");
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error(read.detail);
    expect(read.payloads.oracleObservation?.oracleId).toBe("oracle-compare-0058");
    expect(read.payloads.learningFeed?.lessons).toHaveLength(1);
    expect(read.payloads.learningFeed?.lessons[0]?.mutatesGlobalPolicy).toBe(false);
    expect(read.digests.session_capture).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("lehnt Traversal und fehlendes Capture ab", async () => {
    const root = await mkdtemp(join(tmpdir(), "fabric-emit-bad-"));
    const payloads = basePayloads();
    const missing = await writeFactoryHarnessFiles({
      projectRoot: root,
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      profile: "required",
      syncPolicy: "local-only",
      captureStatus: "unavailable",
      syncStatus: "local",
      hasCheckpointBinding: false,
      emittedAt: at,
      ...payloads,
      checkpointBinding: null,
      oracleObservation: null,
      learningFeed: null,
    });
    expect(missing.ok).toBe(false);
    if (missing.ok) throw new Error("expected reject");
    expect(missing.verdict.code).toBe("capture_required_missing");

    const badName = await writeFactoryHarnessFiles({
      projectRoot: root,
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      profile: "best-effort",
      syncPolicy: "local-only",
      captureStatus: "not-applicable",
      syncStatus: "not-required",
      hasCheckpointBinding: false,
      emittedAt: at,
      ...payloads,
      checkpointBinding: null,
      oracleObservation: null,
      learningFeed: null,
      emissions: [
        {
          schemaVersion: 1,
          kind: "session_capture",
          relativePath: ".factory/evidence/fabric/attempt-02/wrong-name.json",
          digest: null,
          attemptId: "attempt-02",
          sessionId: "sess-worker-a",
          emittedAt: at,
        },
      ],
    });
    expect(badName.ok).toBe(false);
    if (badName.ok) throw new Error("expected reject");
    expect(badName.verdict.code).toBe("manifest_unqualified");
  });
});
