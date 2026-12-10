import { describe, expect, it } from "vitest";
import {
  CheckpointBinding,
  FactoryHarnessBundle,
  HubHarnessManifest,
  SessionCaptureBinding,
} from "@ancientvoid/contracts";
import {
  assertHookEgressLocked,
  bindCheckpoint,
  bindSessionCapture,
  buildHubHarnessManifest,
  emitFactoryHarnessBundle,
  qualifyHarnessAdapter,
} from "../../../src/features/fabric/application/harness-hooks.ts";
import { SPIKE_ENTIRE_0135_HARNESS_ROWS } from "../../../src/features/fabric/infrastructure/isolation-spike.ts";

const at = "2026-12-02T05:00:00.000Z";
const sha = (n = 1) => n.toString(16).padStart(40, "0");

function sessionInput(
  overrides: Partial<Parameters<typeof bindSessionCapture>[0]> = {},
) {
  return {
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
    expectedLeaseId: "lease-01",
    expectedFencingToken: "fence-1",
    ...overrides,
  };
}

describe("EPIC-P96 T96.13b: Factory Harness Hooks (AC-P96-12/13)", () => {
  it("bindet Session-Capture an Attempt + Lease (kein Mixing)", () => {
    const out = bindSessionCapture(sessionInput());
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.verdict.detail);
    const binding = SessionCaptureBinding.parse(out.binding);
    expect(binding.sessionId).toBe("sess-worker-a");
    expect(binding.attemptId).toBe("attempt-02");
  });

  it("weist parallele Worker-Vermischung ab (Session/Workspace)", () => {
    const first = bindSessionCapture(sessionInput());
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.verdict.detail);

    const sessionClash = bindSessionCapture(
      sessionInput({
        attemptId: "attempt-03",
        workspaceId: "ws-b",
        existing: [first.binding],
      }),
    );
    expect(sessionClash.ok).toBe(false);
    if (sessionClash.ok) throw new Error("expected reject");
    expect(sessionClash.verdict.code).toBe("session_conflict");

    const workspaceClash = bindSessionCapture(
      sessionInput({
        attemptId: "attempt-03",
        sessionId: "sess-worker-b",
        workspaceId: "ws-a",
        existing: [first.binding],
      }),
    );
    expect(workspaceClash.ok).toBe(false);
    if (workspaceClash.ok) throw new Error("expected reject");
    expect(workspaceClash.verdict.code).toBe("workspace_conflict");
  });

  it("weist stale Lease/Fencing und unqualifizierten Harness ab", () => {
    const stale = bindSessionCapture(
      sessionInput({ fencingToken: "old", expectedFencingToken: "fence-1" }),
    );
    expect(stale.ok).toBe(false);
    if (stale.ok) throw new Error("expected reject");
    expect(stale.verdict.code).toBe("fencing_stale");

    const bad = bindSessionCapture(sessionInput({ harness: "unknown-droid" }));
    expect(bad.ok).toBe(false);
    if (bad.ok) throw new Error("expected reject");
    expect(bad.verdict.code).toBe("unqualified_harness");
  });

  it("Checkpoint nur an Session desselben Attempts (Q24)", () => {
    const session = bindSessionCapture(sessionInput());
    expect(session.ok).toBe(true);
    if (!session.ok) throw new Error(session.verdict.detail);

    const ok = bindCheckpoint({
      projectId: "project-001",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-worker-a",
      checkpointId: "ckpt-001",
      checkpointObjectRef: "refs/entire/checkpoints/ckpt-001",
      candidateSha: sha(2),
      resolved: true,
      boundAt: at,
      sessionBindings: [session.binding],
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) throw new Error(ok.verdict.detail);
    CheckpointBinding.parse(ok.binding);

    const foreign = bindCheckpoint({
      projectId: "project-001",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-other",
      checkpointId: "ckpt-002",
      resolved: true,
      boundAt: at,
      sessionBindings: [session.binding],
    });
    expect(foreign.ok).toBe(false);
    if (foreign.ok) throw new Error("expected reject");
    expect(foreign.verdict.code).toBe("checkpoint_foreign_session");

    const unresolved = bindCheckpoint({
      projectId: "project-001",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      sessionId: "sess-worker-a",
      checkpointId: "ckpt-trailer-only",
      resolved: false,
      boundAt: at,
      sessionBindings: [session.binding],
    });
    expect(unresolved.ok).toBe(false);
    if (unresolved.ok) throw new Error("expected reject");
    expect(unresolved.verdict.code).toBe("checkpoint_unresolved");
  });

  it("sperrt Hook-Egress und Quarantäne-Umgehung (Q25 / PM96-9)", () => {
    expect(assertHookEgressLocked({ attemptedChannels: [] }).ok).toBe(true);

    const blocked = assertHookEgressLocked({
      attemptedChannels: ["cloud_sync"],
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe("egress_blocked");
    expect(blocked.channel).toBe("cloud_sync");

    const quarantine = assertHookEgressLocked({
      attemptedChannels: [],
      quarantined: true,
    });
    expect(quarantine.ok).toBe(false);
    expect(quarantine.code).toBe("quarantine_required");
  });

  it("Hub-Manifest nur mit supported+captureOk (Spike-Matrix)", () => {
    const rejected = qualifyHarnessAdapter({
      harness: "claude-code",
      capability: "unsupported",
      adapterVersion: "1.0.0",
      entireVersion: "0.13.5",
      headlessOk: false,
      worktreeOk: false,
      captureOk: false,
      qualifiedAt: at,
    });
    expect(rejected.ok).toBe(false);

    const manifest = buildHubHarnessManifest({
      entireVersion: "0.13.5",
      backend: "git-refs",
      updatedAt: at,
      projectId: "project-001",
      candidates: SPIKE_ENTIRE_0135_HARNESS_ROWS.map((row) => ({
        harness: row.harness,
        capability: row.capability,
        adapterVersion: "fabric-1",
        entireVersion: "0.13.5",
        backend: "git-refs",
        headlessOk: row.headlessOk,
        worktreeOk: row.worktreeOk,
        captureOk: row.captureOk,
        qualifiedAt: at,
        matrixReportId: "spike-harness-matrix",
      })),
    });
    const parsed = HubHarnessManifest.parse(manifest);
    expect(parsed.adapters.every((a) => a.capability === "supported" && a.captureOk)).toBe(
      true,
    );
    expect(parsed.adapters.some((a) => a.harness === "opencode")).toBe(true);
    expect(parsed.adapters.some((a) => a.harness === "claude-code")).toBe(false);
  });

  it("emittiert Capture+Evidence+Learning; required ohne Capture → Recovery (Q25)", () => {
    const ok = emitFactoryHarnessBundle({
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
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) throw new Error(ok.verdict.detail);
    const bundle = FactoryHarnessBundle.parse(ok.bundle);
    expect(bundle.emissions.map((e) => e.kind).sort()).toEqual([
      "checkpoint_binding",
      "learning_feed",
      "oracle_observation",
      "provenance_proposal",
      "session_capture",
    ].sort());
    expect(
      bundle.emissions.every((e) => e.relativePath.startsWith(".factory/evidence/")),
    ).toBe(true);

    const missing = emitFactoryHarnessBundle({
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
    });
    expect(missing.ok).toBe(false);
    if (missing.ok) throw new Error("expected reject");
    expect(missing.verdict.code).toBe("capture_required_missing");
    expect(missing.verdict.recoverySuggested).toBe(true);

    const bestEffort = emitFactoryHarnessBundle({
      projectId: "project-001",
      factoryId: "factory-authentication-01",
      taskId: "task-auth-03",
      attemptId: "attempt-02",
      profile: "best-effort",
      syncPolicy: "local-only",
      captureStatus: "unavailable",
      syncStatus: "not-required",
      hasCheckpointBinding: false,
      emittedAt: at,
    });
    expect(bestEffort.ok).toBe(true);
  });
});
