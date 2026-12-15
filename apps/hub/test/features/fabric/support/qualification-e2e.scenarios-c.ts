import { Evidence, FABRIC_SCHEMA_VERSION, FactoryContract, ProjectSpec, QualificationScenarioResult, TaskSpec, type QualificationScenarioResult as QualificationScenarioResultT } from "@ancientvoid/contracts";
import { FabricIntegrationController, buildCombinedCandidate } from "../../../../src/features/fabric/application/integration-controller.ts";
import { createFabricProjectRecord, FabricProjectRuntime } from "../../../../src/features/fabric/domain/project-runtime.ts";
import { reconcileFabricProject } from "../../../../src/features/fabric/domain/reconciler.ts";
import { buildSingleFactoryPlan } from "../../../../src/features/fabric/domain/single-factory.ts";
import { evaluateLearningApply, produceLearningLesson } from "../../../../src/features/fabric/application/learning-producer.ts";
import { validateProvenanceManifest } from "../../../../src/features/fabric/application/entire-adapter.ts";
import { assertHookEgressLocked } from "../../../../src/features/fabric/application/harness-hooks.ts";
import { buildFailureFingerprint } from "../../../../src/features/fabric/infrastructure/fingerprint-registry.ts";
import { contentDigest } from "./qualification-fixture.ts";
import type { ScenarioCtx} from "./qualification-e2e.helpers.ts";
import { INTEGRATION_CAPS, QUAL_TRUSTED_RUNNERS, costs } from "./qualification-e2e.helpers.ts";
import { openWorkspace } from "./qualification-e2e.integration.ts";

export function runPriorAcAttestation(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-ac-attest-10-12-13", "feature", 1);
  const baseSha = ws.baseSha;
  const at = ctx.nextAt();
  const candidateSha = ws.head();
  const ev = Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "evidence-qual-attest",
    requirement: "REQ-QUAL-001",
    oracle: "oracle-qual-e2e",
    oracleVersion: "1.0.0",
    result: "fail",
    inputDigest: contentDigest("attest-input"),
    contractDigest: contentDigest("attest-contract"),
    baseSha,
    candidateSha,
    toolchainDigest: contentDigest(`toolchain:node:${process.version}`),
    environmentDigest: contentDigest("env:local-qual"),
    runnerId: "runner-qual-e2e",
    durationMs: 10,
    recordedAt: at,
  });
  const fp = buildFailureFingerprint({
    category: "environment",
    gate: "integration",
    oracleId: "oracle-qual-e2e",
    errorCode: "attest",
    component: "qual",
    normalizedFailure: "qualification attestation fixture",
    contractRevision: 1,
    scopeId: "scope-qual",
    projectId: "project-qual-attest",
    recordedAt: at,
    baseSha,
    candidateSha,
  });
  const produced = produceLearningLesson({
    evidence: ev,
    fingerprint: fp,
    scope: "global",
    lessonId: "learn-qual-attest",
  });
  const learning =
    produced.ok === true
      ? evaluateLearningApply(produced.lesson, { apply: true })
      : { ok: false as const, code: "rejected_missing_evidence" as const };
  const forged = validateProvenanceManifest({
    proposed: {
      schemaVersion: FABRIC_SCHEMA_VERSION,
      repoId: "repo-x",
      projectId: "project-y",
      factoryId: "factory-z",
      taskId: "task-z",
      attemptId: "attempt-z",
      planRevision: 1,
      contractDigest: contentDigest("forged"),
      baseSha,
      candidateSha,
      harness: { name: "opencode", version: "1.0.0" },
      entire: { version: "0.13.5", backend: "git-refs" },
      sessionIds: ["sess-a"],
      checkpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
      captureStatus: "captured",
      syncStatus: "local",
      checkpointObjectRefs: ["refs/entire/checkpoints/01ARZ3NDEKTSV4RRFFQ69G5FAV"],
      handoverDigest: null,
      parentAttemptIds: [],
      evidenceRefs: [],
    },
    expected: {
      repoId: "repo-expected",
      projectId: "project-expected",
      factoryId: "factory-expected",
      taskId: "task-expected",
      attemptId: "attempt-expected",
      planRevision: 1,
      contractDigest: contentDigest("expected"),
      baseSha,
      candidateSha,
      resolvedCheckpointIds: ["01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    },
    profile: "required",
    syncPolicy: "local-only",
  });
  const egress = assertHookEgressLocked({
    attemptedChannels: ["network"],
    quarantined: true,
  });
  const ok =
    learning.ok === false &&
    learning.code === "rejected_global_auto" &&
    forged.ok === false &&
    egress.ok === false;
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-ac-attest-10-12-13",
    kind: "controlled_fail",
    topology: "single",
    status: "blocked",
    baseSha,
    finalSha: null,
    planRevision: 1,
    satisfiedRequirements: [],
    blockedRequirements: ["REQ-QUAL-001"],
    coveredAc: ["AC-P96-10", "AC-P96-12", "AC-P96-13"],
    coveredQ: ["Q22", "Q24", "Q25"],
    costs: costs({
      wallClockTicks: 1,
      criticalPathTicks: 1,
      budgetMinutesUsed: 1,
      estimatedTokens: 100,
      humanInterventions: 0,
      maxWorkers: 1,
      packageCount: 1,
    }),
    note: ok
      ? "Learning/Provenance/Egress negativ attestiert (kein global Auto-Policy, forged Manifest, Hook-Egress)"
      : "AC-10/12/13 Attestation fehlgeschlagen",
    recordedAt: ctx.nextAt(),
  });
}

export function runControlledFailScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-controlled-fail", "feature", 1);
  const baseSha = ws.baseSha;
  // Implementieren aber Evidence weglassen → darf nicht completed werden.
  const done = ws.completePackage(1, "qual controlled-fail impl");
  const plan = buildSingleFactoryPlan({
    project: ws.root,
    target: "controlled-fail",
    baseSha,
    criteria: [{ id: "REQ-FAIL-001", text: "Unlösbar" }],
    promotion: "auto",
  });
  const task = TaskSpec.parse({ ...plan.task, id: "task-p1", dependsOn: [] });
  const factory = FactoryContract.parse({
    ...plan.factory,
    ownership: { write: ["packages/pkg1/**"], read: ["**"], resources: ["pkg.1"] },
  });
  const project = ProjectSpec.parse({
    ...plan.project,
    target: { ...plan.project.target, repo: ws.root, baseSha },
  });
  const runtime = new FabricProjectRuntime(
    createFabricProjectRecord({
      project,
      factories: [factory],
      tasks: [{ ...task, factoryId: factory.id }],
      planRevision: 1,
      at: ctx.nextAt(),
    }),
  );
  reconcileFabricProject(runtime, ctx.nextAt());
  runtime.acquireLease({
    taskId: "task-p1",
    holderId: "worker-0",
    ttlMs: 60_000,
    at: ctx.nextAt(),
  });
  runtime.setTaskStatus("task-p1", "succeeded", ctx.nextAt());
  const snap = runtime.snapshot();
  const integrated = ws.integrate("qual controlled-fail integrate");
  const built = buildCombinedCandidate({
    projectId: plan.project.id,
    baseSha,
    combinedSha: integrated.sha,
    planRevision: 1,
    constituents: [
      {
        taskId: "task-p1",
        factoryId: factory.id,
        candidateSha: done.sha,
        ownership: factory.ownership,
      },
    ],
    at: ctx.nextAt(),
    id: "cand-fail",
  });
  if (!built.ok) throw new Error(built.detail);
  const enq = new FabricIntegrationController().integrateAndEnqueue({
    project: snap.project,
    candidate: built.candidate,
    evidence: [],
    observedTargetSha: baseSha,
    actor: { role: "integration", capabilities: INTEGRATION_CAPS },
    trustedRunnerIds: QUAL_TRUSTED_RUNNERS,
    at: ctx.nextAt(),
    runtime,
  });
  const ok = !enq.ok && enq.report.status === "blocked" && runtime.phase() !== "completed";
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-controlled-fail",
    kind: "controlled_fail",
    topology: "single",
    status: "blocked",
    baseSha,
    finalSha: null,
    planRevision: 1,
    satisfiedRequirements: [],
    blockedRequirements: ["REQ-FAIL-001"],
    coveredAc: ["AC-P96-1", "AC-P96-5"],
    coveredQ: ["Q01", "Q02"],
    costs: costs({
      wallClockTicks: 2,
      criticalPathTicks: 1,
      budgetMinutesUsed: 1,
      estimatedTokens: 300,
      humanInterventions: 0,
      maxWorkers: 1,
      packageCount: 1,
    }),
    note: ok ? "Fehlende Evidence → blocked, nie completed" : "Kontrolliertes Scheitern verletzt",
    recordedAt: ctx.nextAt(),
  });
}
