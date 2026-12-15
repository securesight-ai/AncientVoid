import { describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricOutboxEntry, LearningLesson, LearningCurateFeed, LearningApplyVerdict, SessionCaptureBinding, CheckpointBinding, HookEgressVerdict, HubHarnessManifest, FactoryHarnessBundle, FactoryHarnessEmission, SessionCaptureVerdict } from "@ancientvoid/contracts";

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
