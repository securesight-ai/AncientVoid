import { FABRIC_SCHEMA_VERSION, FactoryContract, ProjectSpec, QualificationScenarioResult, TaskSpec, type QualificationScenarioKind, type QualificationScenarioResult as QualificationScenarioResultT } from "@ancientvoid/contracts";
import { createFabricProjectRecord, FabricProjectRuntime } from "../../../../src/features/fabric/domain/project-runtime.ts";
import { reconcileFabricProject } from "../../../../src/features/fabric/domain/reconciler.ts";
import { evaluateBaseOracle } from "../../../../src/features/fabric/infrastructure/isolation-spike.ts";
import { buildSingleFactoryPlan } from "../../../../src/features/fabric/domain/single-factory.ts";
import { type QualificationFixtureMode } from "./qualification-fixture.ts";
import type { ScenarioCtx} from "./qualification-e2e.helpers.ts";
import { costs, runWorkerWaves } from "./qualification-e2e.helpers.ts";
import { integrateHappy, multiPackagePlan, openWorkspace } from "./qualification-e2e.integration.ts";

export function runFeatureScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-feature-single", "feature", 1);
  const baseSha = ws.baseSha;
  const plan = buildSingleFactoryPlan({
    project: ws.root,
    target: "feature-qual",
    baseSha,
    criteria: [{ id: "REQ-FEATURE-001", text: "Feature liefert Acceptance" }],
    promotion: "auto",
  });
  // Single-factory task-id anpassen auf task-p1, damit completePackage greift.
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
  const candidates = new Map<string, string>();
  const waves = runWorkerWaves(runtime, ctx, 1, ws, candidates);
  const result = integrateHappy(runtime, ctx, candidates, ws, { promote: true });
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-feature-single",
    kind: "feature",
    topology: "single",
    status: result.status,
    baseSha,
    finalSha: result.finalSha,
    planRevision: 1,
    satisfiedRequirements: result.satisfied,
    blockedRequirements: result.blocked,
    coveredAc: ["AC-P96-1", "AC-P96-5", "AC-P96-11"],
    coveredQ: ["Q01"],
    costs: costs({
      wallClockTicks: waves.waves + waves.leases,
      criticalPathTicks: waves.waves,
      budgetMinutesUsed: Math.max(1, waves.waves),
      estimatedTokens: 1_000,
      humanInterventions: 0,
      maxWorkers: 1,
      packageCount: 1,
    }),
    note: result.note,
    recordedAt: ctx.nextAt(),
  });
}

export function runBugfixScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
  const ws = openWorkspace(ctx, "scn-bugfix", "bugfix", 1);
  const baseSha = ws.baseSha;
  const baseVerify = ws.verifyPackage(1);
  if (baseVerify.ok) throw new Error("Bugfix-Baseline muss fachlich rot sein");
  // Fix vor Fabric-Lauf: Candidate-Arbeit.
  const fixed = ws.completePackage(1, "qual bugfix fix");
  const candidateSha = fixed.sha;
  const baseOracle = evaluateBaseOracle({
    kind: "bugfix_baseline",
    baseSha,
    candidateSha,
    baseResult: "fail",
    baseFailureClass: "functional",
    candidateResult: "pass",
  });
  const plan = buildSingleFactoryPlan({
    project: ws.root,
    target: "bugfix-qual",
    baseSha,
    criteria: [{ id: "REQ-BUG-001", text: "Regression behoben" }],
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
  // Task bereits gefixt — Lease/Succeed ohne erneutes completePackage.
  reconcileFabricProject(runtime, ctx.nextAt());
  const lease = runtime.acquireLease({
    taskId: "task-p1",
    holderId: "worker-0",
    ttlMs: 60_000,
    at: ctx.nextAt(),
  });
  if (!lease.ok) throw new Error(lease.reason);
  runtime.setTaskStatus("task-p1", "succeeded", ctx.nextAt());
  runtime.setFactoryStatus(factory.id, "accepted", ctx.nextAt());
  const candidates = new Map<string, string>([["task-p1", candidateSha]]);
  const result = integrateHappy(runtime, ctx, candidates, ws, { promote: true });
  const status = baseOracle.ok ? result.status : "blocked";
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "scn-bugfix",
    kind: "bugfix",
    topology: "single",
    status,
    baseSha,
    finalSha: status === "completed" ? result.finalSha : null,
    planRevision: 1,
    satisfiedRequirements: status === "completed" ? result.satisfied : [],
    blockedRequirements: status === "completed" ? [] : ["REQ-BUG-001"],
    coveredAc: ["AC-P96-1", "AC-P96-5", "AC-P96-6"],
    coveredQ: ["Q12", "Q14"],
    costs: costs({
      wallClockTicks: 2,
      criticalPathTicks: 1,
      budgetMinutesUsed: 1,
      estimatedTokens: 1_200,
      humanInterventions: 0,
      maxWorkers: 1,
      packageCount: 1,
    }),
    note: baseOracle.ok ? result.note : baseOracle.detail,
    recordedAt: ctx.nextAt(),
  });
}

export function runMultiPackageScenario(
  ctx: ScenarioCtx,
  kind: Extract<QualificationScenarioKind, "greenfield" | "brownfield" | "worker_scale">,
  packageCount: number,
  maxWorkers: number,
  id: string,
): QualificationScenarioResultT {
  const mode: QualificationFixtureMode = kind === "brownfield" ? "brownfield" : "greenfield";
  const ws = openWorkspace(ctx, id, mode, packageCount);
  const baseSha = ws.baseSha;
  const { record, topology } = multiPackagePlan({
    projectId: id.replace(/[^a-z0-9-]/g, "-").slice(0, 64),
    packageCount,
    maxWorkers,
    baseSha,
    repoPath: ws.root,
    rootIntent:
      kind === "brownfield"
        ? "Brownfield-Kompatibilität"
        : `Greenfield ${packageCount} Pakete / ${maxWorkers} Worker`,
    brownfield: kind === "brownfield",
  });
  const runtime = new FabricProjectRuntime(record);
  const candidates = new Map<string, string>();
  // Brownfield: Bestand schon grün — nur offene Blätter brauchen Worker; SHA der Basis für schon fertige?
  // Alle Tasks starten pending; completePackage macht auch bereits-grüne Pakete idempotent grün + Commit.
  const waves = runWorkerWaves(runtime, ctx, maxWorkers, ws, candidates);
  const result = integrateHappy(runtime, ctx, candidates, ws, { promote: true });
  return QualificationScenarioResult.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    kind,
    topology,
    status: result.status,
    baseSha,
    finalSha: result.finalSha,
    planRevision: 1,
    satisfiedRequirements: result.satisfied,
    blockedRequirements: result.blocked,
    coveredAc:
      kind === "worker_scale"
        ? ["AC-P96-1", "AC-P96-3", "AC-P96-11"]
        : kind === "brownfield"
          ? ["AC-P96-1", "AC-P96-6", "AC-P96-8"]
          : ["AC-P96-1", "AC-P96-3", "AC-P96-5", "AC-P96-11"],
    coveredQ: kind === "greenfield" ? ["Q01", "Q06"] : kind === "brownfield" ? ["Q14"] : ["Q01"],
    costs: costs({
      wallClockTicks: waves.waves + waves.leases,
      criticalPathTicks: waves.waves,
      budgetMinutesUsed: Math.max(1, waves.waves * 2),
      estimatedTokens: packageCount * 1_000,
      humanInterventions: 0,
      maxWorkers,
      packageCount,
    }),
    note: result.note,
    recordedAt: ctx.nextAt(),
  });
}
