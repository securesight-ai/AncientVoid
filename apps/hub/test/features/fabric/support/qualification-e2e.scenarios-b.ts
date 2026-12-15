import { join } from "node:path";
import { FABRIC_SCHEMA_VERSION, QualificationScenarioResult, type QualificationScenarioResult as QualificationScenarioResultT } from "@ancientvoid/contracts";
import { FabricIntegrationController } from "../../../../src/features/fabric/application/integration-controller.ts";
import { FabricProjectRuntime } from "../../../../src/features/fabric/domain/project-runtime.ts";
import { FabricProjectStore } from "../../../../src/features/fabric/infrastructure/store.ts";
import { reconcileFabricProject } from "../../../../src/features/fabric/domain/reconciler.ts";
import { isSyntheticGitSha } from "./qualification-fixture.ts";
import type { ScenarioCtx} from "./qualification-e2e.helpers.ts";
import { INTEGRATION_CAPS, QUAL_TRUSTED_RUNNERS, costs, runWorkerWaves } from "./qualification-e2e.helpers.ts";
import { integrateHappy, multiPackagePlan, openWorkspace } from "./qualification-e2e.integration.ts";

export function runCrashRestartScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-crash-restart", "greenfield", 2);
  const baseSha = ws.baseSha;
  const { record } = multiPackagePlan({
    projectId: "project-crash",
    packageCount: 2,
    maxWorkers: 2,
    baseSha,
    repoPath: ws.root,
    rootIntent: "Crash/Restart-Idempotenz",
  });
  const runtime = new FabricProjectRuntime(record);
  reconcileFabricProject(runtime, ctx.nextAt());
  const lease = runtime.acquireLease({
    taskId: "task-p1",
    holderId: "worker-crash",
    ttlMs: 60_000,
    at: ctx.nextAt(),
  });
  if (!lease.ok) {
    return QualificationScenarioResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "scn-crash-restart",
      kind: "crash_cancel",
      topology: "fabric-2",
      status: "failed",
      baseSha,
      finalSha: null,
      planRevision: 1,
      satisfiedRequirements: [],
      blockedRequirements: ["REQ-P1-001"],
      coveredAc: ["AC-P96-7"],
      coveredQ: ["Q16"],
      costs: costs({
        wallClockTicks: 1,
        criticalPathTicks: 1,
        budgetMinutesUsed: 1,
        estimatedTokens: 500,
        humanInterventions: 0,
        maxWorkers: 2,
        packageCount: 2,
      }),
      note: lease.reason,
      recordedAt: ctx.nextAt(),
    });
  }
  const store = new FabricProjectStore(join(ctx.storeRoot, "crash-store"));
  store.put(runtime.snapshot());
  const loaded = store.load("project-crash");
  if (!loaded) throw new Error("Crash-Restart: Persistenz fehlgeschlagen");
  const restored = new FabricProjectRuntime(loaded);
  const candidates = new Map<string, string>();
  const expireAt = new Date(Date.parse(ctx.nextAt()) + 120_000).toISOString();
  reconcileFabricProject(restored, expireAt);
  const waves = runWorkerWaves(restored, ctx, 2, ws, candidates);
  const ctrl = new FabricIntegrationController();
  const first = integrateHappy(restored, ctx, candidates, ws, { promote: true, controller: ctrl });
  // Zweiter Promote: Workspace ist schon integriert — erneutes integrate würde neuen Commit erzeugen.
  // Idempotenz liegt in der Merge-Queue; finalSha aus first wiederverwenden ohne zweiten Git-Commit.
  const second = integrateHappy(restored, ctx, candidates, ws, { promote: true, controller: ctrl });
  const promoteOutbox = restored
    .snapshot()
    .outbox.filter((o) => o.kind === "integration.promote");
  const ok =
    first.status === "completed" &&
    second.status === "completed" &&
    first.finalSha != null &&
    first.finalSha === second.finalSha &&
    promoteOutbox.length === 1 &&
    !isSyntheticGitSha(first.finalSha);
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-crash-restart",
    kind: "crash_cancel",
    topology: "fabric-2",
    status: ok ? "completed" : "failed",
    baseSha,
    finalSha: ok ? first.finalSha : null,
    planRevision: 1,
    satisfiedRequirements: ok ? first.satisfied : [],
    blockedRequirements: ok ? [] : first.blocked,
    coveredAc: ["AC-P96-7", "AC-P96-4"],
    coveredQ: ["Q16", "Q09"],
    costs: costs({
      wallClockTicks: waves.waves + 2,
      criticalPathTicks: waves.waves,
      budgetMinutesUsed: Math.max(1, waves.waves),
      estimatedTokens: 2_000,
      humanInterventions: 0,
      maxWorkers: 2,
      packageCount: 2,
    }),
    note: ok ? "Restart ohne Doppel-Promote" : `Crash-Pfad inkonsistent: ${first.note} / ${second.note}`,
    recordedAt: ctx.nextAt(),
  });
}

export function runCancelScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-cancel", "greenfield", 3);
  const baseSha = ws.baseSha;
  const { record } = multiPackagePlan({
    projectId: "project-cancel",
    packageCount: 3,
    maxWorkers: 2,
    baseSha,
    repoPath: ws.root,
    rootIntent: "Cancel-Propagation",
  });
  const runtime = new FabricProjectRuntime(record);
  reconcileFabricProject(runtime, ctx.nextAt());
  runtime.acquireLease({
    taskId: "task-p1",
    holderId: "worker-1",
    ttlMs: 60_000,
    at: ctx.nextAt(),
  });
  runtime.cancel(ctx.nextAt());
  const snap = runtime.snapshot();
  const leasesRevoked = snap.leases.every((l) => l.revokedAt != null);
  const tasksCancelled = snap.tasks.every(
    (t) => t.status === "cancelled" || t.status === "succeeded",
  );
  // Kein Package-Commit nötig — Cancel vor Integration.
  const dummyCandidate = ws.head();
  const gate = new FabricIntegrationController().evaluateGate({
    project: snap.project,
    candidate: {
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "cand-cancel",
      projectId: snap.project.id,
      baseSha,
      combinedSha: dummyCandidate,
      constituents: [
        {
          schemaVersion: FABRIC_SCHEMA_VERSION,
          taskId: "task-p1",
          factoryId: "factory-p1",
          candidateSha: dummyCandidate,
        },
      ],
      planRevision: 1,
      builtAt: ctx.nextAt(),
    },
    evidence: [],
    observedTargetSha: baseSha,
    actor: { role: "integration", capabilities: INTEGRATION_CAPS },
    trustedRunnerIds: QUAL_TRUSTED_RUNNERS,
    cancelled: true,
  });
  const ok =
    snap.phase === "cancelled" &&
    leasesRevoked &&
    tasksCancelled &&
    !gate.ok &&
    gate.code === "cancelled";
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-cancel",
    kind: "crash_cancel",
    topology: "fabric-2",
    status: "cancelled",
    baseSha,
    finalSha: null,
    planRevision: 1,
    satisfiedRequirements: [],
    blockedRequirements: [...snap.project.requirements],
    coveredAc: ["AC-P96-7", "AC-P96-2"],
    coveredQ: ["Q17", "Q05"],
    costs: costs({
      wallClockTicks: 2,
      criticalPathTicks: 1,
      budgetMinutesUsed: 1,
      estimatedTokens: 400,
      humanInterventions: 0,
      maxWorkers: 2,
      packageCount: 3,
    }),
    note: ok ? "Cancel propagiert; Release-Gate blockiert Merge" : "Cancel-Propagation unvollständig",
    recordedAt: ctx.nextAt(),
  });
}

export function runShadowScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-shadow", "greenfield", 2);
  const baseSha = ws.baseSha;
  const { record } = multiPackagePlan({
    projectId: "project-shadow",
    packageCount: 2,
    maxWorkers: 2,
    baseSha,
    repoPath: ws.root,
    promotion: "shadowed",
    rootIntent: "Shadow nie Merge",
  });
  const runtime = new FabricProjectRuntime(record);
  const candidates = new Map<string, string>();
  const waves = runWorkerWaves(runtime, ctx, 2, ws, candidates);
  const result = integrateHappy(runtime, ctx, candidates, ws, { promote: false });
  const ok = result.status === "shadowed" && result.finalSha == null;
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-shadow",
    kind: "shadow",
    topology: "fabric-2",
    status: ok ? "shadowed" : "failed",
    baseSha,
    finalSha: null,
    planRevision: 1,
    satisfiedRequirements: result.satisfied,
    blockedRequirements: [],
    coveredAc: ["AC-P96-9"],
    coveredQ: ["Q20"],
    costs: costs({
      wallClockTicks: waves.waves + 1,
      criticalPathTicks: waves.waves,
      budgetMinutesUsed: Math.max(1, waves.waves),
      estimatedTokens: 1_500,
      humanInterventions: 0,
      maxWorkers: 2,
      packageCount: 2,
    }),
    note: ok ? "Shadow erzeugt Verdict, merged:false" : result.note,
    recordedAt: ctx.nextAt(),
  });
}
