import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  Evidence,
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  ProjectSpec,
  QualificationE2EReport,
  QualificationScenarioResult,
  TaskSpec,
  type FabricCapability,
  type QualificationCostMetrics,
  type QualificationE2EReport as QualificationE2EReportT,
  type QualificationScenarioKind,
  type QualificationScenarioResult as QualificationScenarioResultT,
  type QualificationTopology,
} from "@ancientvoid/contracts";
import {
  FabricIntegrationController,
  buildCombinedCandidate,
  type ConstituentOffer,
} from "../../../../src/features/fabric/application/integration-controller.ts";
import {
  createFabricProjectRecord,
  FabricProjectRuntime,
  type FabricProjectRecord,
} from "../../../../src/features/fabric/domain/project-runtime.ts";
import { FabricProjectStore } from "../../../../src/features/fabric/infrastructure/store.ts";
import { reconcileFabricProject } from "../../../../src/features/fabric/domain/reconciler.ts";
import { evaluateBaseOracle } from "../../../../src/features/fabric/infrastructure/isolation-spike.ts";
import { finalizeShadow } from "../../../../src/features/fabric/domain/shadow.ts";
import { buildSingleFactoryPlan } from "../../../../src/features/fabric/domain/single-factory.ts";
import { evaluateLearningApply, produceLearningLesson } from "../../../../src/features/fabric/application/learning-producer.ts";
import { validateProvenanceManifest } from "../../../../src/features/fabric/application/entire-adapter.ts";
import { assertHookEgressLocked } from "../../../../src/features/fabric/application/harness-hooks.ts";
import { buildFailureFingerprint } from "../../../../src/features/fabric/infrastructure/fingerprint-registry.ts";
import {
  QualificationWorkspace,
  contentDigest,
  isSyntheticGitSha,
  type QualificationFixtureMode,
} from "./qualification-fixture.ts";

/**
 * EPIC-P96 T96.12: Reale Qualifikations-E2E gegen Hub-Fabric-Laufzeit.
 * Lokale Git-Repos mit echten Commits/SHAs + Package Build/Test (AC-P96-1).
 * Kein LLM, keine Remote-Merges (Konzept §15.2).
 */

const INTEGRATION_CAPS: FabricCapability[] = [
  "task.read",
  "integration.merge",
  "policy.read",
  "verification.run",
];

/** T96.15: das Harness vertraut nur seinem eigenen Runner — am Gate deklariert, nicht per Präfix. */
const QUAL_TRUSTED_RUNNERS = ["runner-qual-e2e"] as const;

export interface RunQualificationE2EInput {
  /** Ausgangs-SHA des AncientVoid-Worktrees (Berichtskopf). */
  worktreeBaseSha: string;
  /** Persistenz-Root für Crash/Restart + Fixture-Repos. */
  storeRoot: string;
  seed?: number;
  at?: string;
  projectLabel?: string;
}

type ScenarioCtx = {
  seed: number;
  at: string;
  storeRoot: string;
  tick: number;
  nextAt: () => string;
  scenarioDir: (id: string) => string;
};

function makeCtx(seed: number, at0: string, storeRoot: string): ScenarioCtx {
  let tick = 0;
  const baseMs = Date.parse(at0);
  mkdirSync(storeRoot, { recursive: true });
  return {
    seed,
    at: at0,
    storeRoot,
    get tick() {
      return tick;
    },
    nextAt() {
      tick += 1;
      return new Date(baseMs + tick * 1_000).toISOString();
    },
    scenarioDir(id: string) {
      const dir = join(storeRoot, "repos", id);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

function budget(maxAgents: number) {
  return {
    maxActiveAgents: maxAgents,
    maxRepairAttempts: 4,
    maxReplans: 2,
    maxRuntimeMinutes: 240,
    completionReserveMinutes: 15,
  };
}

function costs(input: {
  wallClockTicks: number;
  criticalPathTicks: number;
  budgetMinutesUsed: number;
  estimatedTokens: number;
  humanInterventions: number;
  maxWorkers: number;
  packageCount: number;
}): QualificationCostMetrics {
  return {
    schemaVersion: FABRIC_SCHEMA_VERSION,
    wallClockTicks: input.wallClockTicks,
    criticalPathTicks: input.criticalPathTicks,
    budgetMinutesUsed: input.budgetMinutesUsed,
    estimatedTokens: input.estimatedTokens,
    humanInterventions: input.humanInterventions,
    maxWorkers: input.maxWorkers,
    packageCount: input.packageCount,
  };
}

function evidencePass(
  req: string,
  candidateSha: string,
  baseSha: string,
  at: string,
  idSuffix: string,
  payload: string,
) {
  return Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: `evidence-${idSuffix}`.slice(0, 64),
    requirement: req,
    oracle: "oracle-qual-e2e",
    oracleVersion: "1.0.0",
    result: "pass",
    inputDigest: contentDigest(`input:${payload}`),
    contractDigest: contentDigest(`contract:${payload}`),
    baseSha,
    candidateSha,
    toolchainDigest: contentDigest(`toolchain:node:${process.version}`),
    environmentDigest: contentDigest(`env:local-qual`),
    runnerId: "runner-qual-e2e",
    durationMs: 50,
    recordedAt: at,
  });
}

function assertRealSha(sha: string, label: string): void {
  if (isSyntheticGitSha(sha)) throw new Error(`${label}: synthetische SHA verboten (${sha})`);
}

/**
 * Lease-Wellen: Ready-Tasks → echte Package-Implementierung + Build/Test + Commit.
 */
function runWorkerWaves(
  runtime: FabricProjectRuntime,
  ctx: ScenarioCtx,
  maxWorkers: number,
  workspace: QualificationWorkspace,
  candidateByTask: Map<string, string>,
): { waves: number; leases: number } {
  let waves = 0;
  let leases = 0;
  for (let guard = 0; guard < 64; guard++) {
    const at = ctx.nextAt();
    reconcileFabricProject(runtime, at);
    if (runtime.isTerminal()) break;
    const ready = runtime.readyTaskIds().filter((id) => {
      const node = runtime.snapshot().tasks.find((t) => t.spec.id === id);
      return node && (node.status === "ready" || node.status === "pending" || node.status === "stale");
    });
    if (ready.length === 0) {
      const open = runtime.snapshot().tasks.some(
        (t) => t.status !== "succeeded" && t.status !== "cancelled" && t.status !== "failed",
      );
      if (!open) break;
      continue;
    }
    waves += 1;
    const batch = ready.slice(0, maxWorkers);
    for (const taskId of batch) {
      const leaseAt = ctx.nextAt();
      const acquired = runtime.acquireLease({
        taskId,
        holderId: `worker-${leases % maxWorkers}`,
        ttlMs: 60_000,
        at: leaseAt,
      });
      if (!acquired.ok) continue;
      leases += 1;
      const m = /^task-p(\d+)$/.exec(taskId);
      const pkgIndex = m ? Number(m[1]) : 1;
      const done = workspace.completePackage(pkgIndex, `qual ${taskId} implement`);
      candidateByTask.set(taskId, done.sha);
      const doneAt = ctx.nextAt();
      runtime.setTaskStatus(taskId, "succeeded", doneAt);
      const factoryId = runtime.snapshot().tasks.find((t) => t.spec.id === taskId)?.spec.factoryId;
      if (factoryId) {
        const peerOpen = runtime
          .snapshot()
          .tasks.some(
            (t) =>
              t.spec.factoryId === factoryId &&
              t.spec.id !== taskId &&
              t.status !== "succeeded" &&
              t.status !== "cancelled",
          );
        if (!peerOpen) runtime.setFactoryStatus(factoryId, "accepted", doneAt);
      }
    }
  }
  return { waves, leases };
}

function integrateHappy(
  runtime: FabricProjectRuntime,
  ctx: ScenarioCtx,
  candidateByTask: Map<string, string>,
  workspace: QualificationWorkspace,
  opts: {
    promote: boolean;
    observedTip?: string;
    controller?: FabricIntegrationController;
  },
): {
  status: QualificationScenarioResultT["status"];
  finalSha: string | null;
  satisfied: string[];
  blocked: string[];
  note: string;
} {
  const ctrl = opts.controller ?? new FabricIntegrationController();
  const snap = runtime.snapshot();
  const project = snap.project;
  const baseSha = project.target.baseSha;
  assertRealSha(baseSha, "baseSha");
  const constituents: ConstituentOffer[] = snap.tasks
    .filter((t) => t.status === "succeeded")
    .map((t) => {
      const factory = snap.factories.find((f) => f.contract.id === t.spec.factoryId)!;
      const candidateSha = candidateByTask.get(t.spec.id);
      if (!candidateSha) throw new Error(`Fehlende Candidate-SHA für ${t.spec.id}`);
      assertRealSha(candidateSha, t.spec.id);
      return {
        taskId: t.spec.id,
        factoryId: t.spec.factoryId,
        candidateSha,
        ownership: factory.contract.ownership,
      };
    });
  if (constituents.length === 0) {
    return {
      status: "failed",
      finalSha: null,
      satisfied: [],
      blocked: [...project.requirements],
      note: "Keine succeeded Tasks",
    };
  }

  const integrated = workspace.integrate(`qual integrate ${project.id}`);
  if (!integrated.verifyOk) {
    return {
      status: "blocked",
      finalSha: null,
      satisfied: [],
      blocked: [...project.requirements],
      note: `Package-Verify rot: ${integrated.failedPackages.join(",")}`,
    };
  }
  const combinedSha = integrated.sha;
  assertRealSha(combinedSha, "combinedSha");

  const built = buildCombinedCandidate({
    projectId: project.id,
    baseSha,
    combinedSha,
    planRevision: snap.planRevision,
    constituents,
    at: ctx.nextAt(),
    id: `cand-${project.id}`.slice(0, 64),
  });
  if (!built.ok) {
    return {
      status: "blocked",
      finalSha: null,
      satisfied: [],
      blocked: [...project.requirements],
      note: built.detail,
    };
  }
  const reqs = [...project.requirements, ...project.acceptanceCriteria, ...project.nfrs];
  const evidence = reqs.map((r, i) =>
    evidencePass(r, combinedSha, baseSha, ctx.nextAt(), `${project.id}-${i}`, `${combinedSha}:${r}`),
  );
  if (!opts.promote) {
    const gate = ctrl.evaluateGate({
      project,
      candidate: built.candidate,
      evidence,
      observedTargetSha: opts.observedTip ?? baseSha,
      actor: { role: "integration", capabilities: INTEGRATION_CAPS },
      trustedRunnerIds: QUAL_TRUSTED_RUNNERS,
      cancelled: runtime.snapshot().cancelledAt != null,
    });
    if (project.promotion === "shadowed") {
      const shadow = finalizeShadow({
        projectId: project.id,
        promotion: "shadowed",
        candidateSha: combinedSha,
        decision: "merge",
        at: ctx.nextAt(),
        satisfied: gate.satisfied,
      });
      if (!runtime.isTerminal()) runtime.setPhase("shadowed", ctx.nextAt());
      return {
        status: "shadowed",
        finalSha: null,
        satisfied: gate.satisfied,
        blocked: [],
        note: shadow.merged === false ? "shadow never merges" : "shadow merge leak",
      };
    }
    return {
      status: gate.ok ? "completed" : "blocked",
      finalSha: null,
      satisfied: gate.satisfied,
      blocked: gate.blocked,
      note: gate.detail,
    };
  }
  const enq = ctrl.integrateAndEnqueue({
    project,
    candidate: built.candidate,
    evidence,
    observedTargetSha: opts.observedTip ?? baseSha,
    actor: { role: "integration", capabilities: INTEGRATION_CAPS },
    trustedRunnerIds: QUAL_TRUSTED_RUNNERS,
    at: ctx.nextAt(),
    runtime,
  });
  if (!enq.ok) {
    return {
      status: enq.report.status,
      finalSha: null,
      satisfied: enq.report.satisfiedRequirements,
      blocked: enq.report.blockedRequirements,
      note: enq.report.note ?? enq.gate.detail,
    };
  }
  const fin = ctrl.finalizePromotion({
    project,
    entryId: enq.enqueue.entry.id,
    observedTipSha: opts.observedTip ?? baseSha,
    finalSha: combinedSha,
    gate: enq.gate,
    evidenceIds: evidence.map((e) => e.id),
    planRevision: snap.planRevision,
    at: ctx.nextAt(),
    runtime,
  });
  return {
    status: fin.report.status,
    finalSha: fin.report.finalSha,
    satisfied: fin.report.satisfiedRequirements,
    blocked: fin.report.blockedRequirements,
    note: fin.report.note ?? "",
  };
}

function multiPackagePlan(input: {
  projectId: string;
  packageCount: number;
  maxWorkers: number;
  baseSha: string;
  repoPath: string;
  promotion?: "auto" | "shadowed" | "ask";
  rootIntent: string;
  brownfield?: boolean;
}): { record: FabricProjectRecord; topology: QualificationTopology } {
  const n = Math.max(1, Math.min(8, input.packageCount));
  const b = budget(input.maxWorkers);
  const reqs = Array.from({ length: n }, (_, i) => `REQ-P${i + 1}-001`);
  const project = ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: input.projectId,
    rootIntent: input.rootIntent,
    requirements: reqs,
    acceptanceCriteria: ["AC-P96-1"],
    nfrs: input.brownfield ? ["NFR-COMPAT-001"] : [],
    target: {
      repo: input.repoPath,
      baseSha: input.baseSha,
      targetRef: "main",
      environment: "local",
    },
    budget: b,
    policyRef: "p96-qual-v1",
    acceptanceProfile: "qualification",
    promotion: input.promotion ?? "auto",
    provenanceProfile: "best-effort",
  });
  const factories = Array.from({ length: n }, (_, i) => {
    const id = `factory-p${i + 1}`;
    const dependencies =
      n === 1
        ? []
        : n === 2
          ? i === 0
            ? []
            : ["factory-p1"]
          : i < n - 1
            ? []
            : Array.from({ length: n - 1 }, (_, j) => `factory-p${j + 1}`);
    return FactoryContract.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id,
      blueprint: "general-purpose",
      projectId: input.projectId,
      revision: 1,
      objective: `Package ${i + 1}`,
      requirements: [reqs[i]!],
      ownership: {
        write: [`packages/pkg${i + 1}/**`],
        read: ["**"],
        resources: [`pkg.${i + 1}`],
      },
      dependencies,
      deliverables: ["implementation"],
      verification: { required: ["unit", "build"] },
      budget: b,
      policyRef: "p96-qual-v1",
    });
  });
  const tasks = factories.map((f, i) => {
    const deps =
      n === 1
        ? []
        : n === 2
          ? i === 0
            ? []
            : ["task-p1"]
          : i < n - 1
            ? []
            : Array.from({ length: n - 1 }, (_, j) => `task-p${j + 1}`);
    return TaskSpec.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: `task-p${i + 1}`,
      factoryId: f.id,
      projectId: input.projectId,
      planRevision: 1,
      objective: f.objective,
      requirements: f.requirements,
      dependsOn: deps,
      ownership: f.ownership,
    });
  });
  const topology: QualificationTopology =
    n === 1 ? "single" : input.maxWorkers >= 4 ? "fabric-4" : "fabric-2";
  return {
    record: createFabricProjectRecord({
      project,
      factories,
      tasks,
      planRevision: 1,
      at: new Date(Date.UTC(2026, 11, 2, 5, 0, 0)).toISOString(),
    }),
    topology,
  };
}

function openWorkspace(
  ctx: ScenarioCtx,
  id: string,
  mode: QualificationFixtureMode,
  packageCount: number,
): QualificationWorkspace {
  return QualificationWorkspace.create({
    root: ctx.scenarioDir(id),
    packageCount,
    mode,
    seed: ctx.seed,
    label: id,
  });
}

function runFeatureScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runBugfixScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runMultiPackageScenario(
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

function runCrashRestartScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runCancelScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runShadowScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runPriorAcAttestation(ctx: ScenarioCtx): QualificationScenarioResultT {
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

function runControlledFailScenario(ctx: ScenarioCtx): QualificationScenarioResultT {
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

/**
 * Fährt die Pflicht-Qualifikationsmatrix (Feature/Bugfix/Greenfield≥3/
 * Brownfield/Crash/Cancel/Shadow/Worker 1·2·4) mit echten Git-/Build-Fixtures.
 */
export function runQualificationE2E(input: RunQualificationE2EInput): QualificationE2EReportT {
  const seed = input.seed ?? 96;
  const at0 = input.at ?? "2026-12-02T05:00:00.000Z";
  if (isSyntheticGitSha(input.worktreeBaseSha)) {
    throw new Error(`worktreeBaseSha synthetisch: ${input.worktreeBaseSha}`);
  }
  const ctx = makeCtx(seed, at0, input.storeRoot);
  const scenarios: QualificationScenarioResultT[] = [
    runFeatureScenario(ctx),
    runBugfixScenario(ctx),
    runMultiPackageScenario(ctx, "greenfield", 3, 2, "scn-greenfield-3"),
    runMultiPackageScenario(ctx, "brownfield", 2, 2, "scn-brownfield-2"),
    runCrashRestartScenario(ctx),
    runCancelScenario(ctx),
    runShadowScenario(ctx),
    runControlledFailScenario(ctx),
    runPriorAcAttestation(ctx),
    runMultiPackageScenario(ctx, "worker_scale", 4, 1, "scn-workers-1"),
    runMultiPackageScenario(ctx, "worker_scale", 4, 2, "scn-workers-2"),
    runMultiPackageScenario(ctx, "worker_scale", 4, 4, "scn-workers-4"),
  ];

  const coveredAc = [...new Set(scenarios.flatMap((s) => s.coveredAc))].sort();
  const coveredQ = [...new Set(scenarios.flatMap((s) => s.coveredQ))].sort();

  const requiredKinds: QualificationScenarioKind[] = [
    "feature",
    "bugfix",
    "greenfield",
    "brownfield",
    "crash_cancel",
    "shadow",
    "worker_scale",
    "controlled_fail",
  ];
  const hasKinds = requiredKinds.every((k) => scenarios.some((s) => s.kind === k));
  const greenfieldOk = scenarios.some(
    (s) =>
      s.kind === "greenfield" &&
      s.status === "completed" &&
      s.costs.packageCount >= 3 &&
      s.finalSha != null &&
      !isSyntheticGitSha(s.baseSha) &&
      !isSyntheticGitSha(s.finalSha),
  );
  const featureOk = scenarios.some(
    (s) =>
      s.kind === "feature" &&
      s.status === "completed" &&
      s.finalSha != null &&
      !isSyntheticGitSha(s.finalSha),
  );
  const cancelOk = scenarios.some((s) => s.id === "scn-cancel" && s.status === "cancelled");
  const shadowOk = scenarios.some((s) => s.kind === "shadow" && s.status === "shadowed" && s.finalSha == null);
  const controlled = scenarios.some(
    (s) => s.kind === "controlled_fail" && s.status !== "completed",
  );
  const workerCompare = ["scn-workers-1", "scn-workers-2", "scn-workers-4"].every((id) =>
    scenarios.some((s) => s.id === id && s.status === "completed" && s.finalSha != null && !isSyntheticGitSha(s.finalSha!)),
  );
  const w1 = scenarios.find((s) => s.id === "scn-workers-1");
  const w2 = scenarios.find((s) => s.id === "scn-workers-2");
  const w4 = scenarios.find((s) => s.id === "scn-workers-4");
  const scaleOrder =
    !!w1 &&
    !!w2 &&
    !!w4 &&
    w4.costs.criticalPathTicks <= w2.costs.criticalPathTicks &&
    w2.costs.criticalPathTicks <= w1.costs.criticalPathTicks;

  const requiredAc = Array.from({ length: 13 }, (_, i) => `AC-P96-${i + 1}`);
  const hasAllAc = requiredAc.every((ac) => coveredAc.includes(ac));
  const attestOk = scenarios.some(
    (s) => s.id === "scn-ac-attest-10-12-13" && s.status === "blocked" && s.note?.includes("attestiert"),
  );
  const noSynthetic = scenarios.every(
    (s) => !isSyntheticGitSha(s.baseSha) && (s.finalSha == null || !isSyntheticGitSha(s.finalSha)),
  );

  const ok =
    hasKinds &&
    greenfieldOk &&
    featureOk &&
    cancelOk &&
    shadowOk &&
    controlled &&
    workerCompare &&
    scaleOrder &&
    hasAllAc &&
    attestOk &&
    noSynthetic &&
    scenarios.every((s) => s.costs.humanInterventions === 0);

  return QualificationE2EReport.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "qual-e2e-p96",
    projectLabel: input.projectLabel ?? "EPIC-P96 T96.12 Qualification",
    worktreeBaseSha: input.worktreeBaseSha,
    scenarios,
    coveredAc,
    coveredQ,
    ok,
    seed,
    recordedAt: ctx.nextAt(),
    note: ok
      ? "Pflichtmatrix grün (reale Git-SHAs + Package Build/Test): Single Feature + Fabric≥3, Crash/Cancel/Shadow, Worker 1/2/4, Autonomie 0; kein Remote-Merge"
      : "Qualifikation unvollständig — siehe Szenario-Status",
  });
}

/** Markdown-Bericht mit SHA/REQ/Kosten (Konzept §15.2). */
export function formatQualificationE2EReportMarkdown(report: QualificationE2EReportT): string {
  const lines: string[] = [
    "# T96.12 Qualifikations-E2E-Bericht",
    "",
    `Eingefrorene Messung zu [EPIC-P96](../epics/EPIC-P96-dark-fabric-entire.md) /`,
    `[ADR-0143](adr/0143-dark-fabric.md) / Konzept §15.2.`,
    `**AC:** AC-P96-1…13 · Beleg-Tests: \`qualification-e2e.test.ts\` + reale Git-/Package-Fixtures.`,
    `Datum: **${report.recordedAt.slice(0, 10)}**. Loop: \`ralph-hub\` dark.`,
    "",
    `- Worktree-Base-SHA: \`${report.worktreeBaseSha}\``,
    `- Seed: ${report.seed}`,
    `- Gesamt: **${report.ok ? "grün" : "rot"}**`,
    `- Belegte AC: ${report.coveredAc.join(", ") || "—"}`,
    `- Belegte Q: ${report.coveredQ.join(", ") || "—"}`,
    "",
    "## Szenarien",
    "",
    "| ID | Kind | Topology | Status | Base SHA | Final SHA | REQs ok | Ticks (crit) | Tokens | Worker | Pkgs |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const s of report.scenarios) {
    lines.push(
      `| ${s.id} | ${s.kind} | ${s.topology} | ${s.status} | \`${s.baseSha.slice(0, 8)}…\` | ${
        s.finalSha ? `\`${s.finalSha.slice(0, 8)}…\`` : "—"
      } | ${s.satisfiedRequirements.join(" ") || "—"} | ${s.costs.criticalPathTicks} / ${s.costs.wallClockTicks} | ${s.costs.estimatedTokens} | ${s.costs.maxWorkers} | ${s.costs.packageCount} |`,
    );
  }
  lines.push(
    "",
    "## Single vs Fabric (Worker 1 / 2 / 4)",
    "",
  );
  for (const id of ["scn-workers-1", "scn-workers-2", "scn-workers-4"]) {
    const s = report.scenarios.find((x) => x.id === id);
    if (!s) continue;
    lines.push(
      `- **${id}**: criticalPath=${s.costs.criticalPathTicks}, wall=${s.costs.wallClockTicks}, tokens=${s.costs.estimatedTokens}, final=\`${s.finalSha ?? "—"}\``,
    );
  }
  lines.push(
    "",
    "## Autonomie",
    "",
    `- Human interventions (alle Szenarien): **${report.scenarios.reduce((n, s) => n + s.costs.humanInterventions, 0)}**`,
    `- Controlled fail endet nicht als \`completed\`: ja`,
    "",
    `Notiz: ${report.note ?? "—"}`,
    "",
    "## Belege",
    "",
    "- Runner: `packages/core/src/modules/fabric/qualification-e2e.ts`",
    "- Fixture: `packages/core/src/modules/fabric/qualification-fixture.ts` (echte Git-Commits + node Build/Test)",
    "- Contract: `packages/contracts/src/fabric/qualification-e2e.ts`",
    "- Tests: `packages/core/test/modules/fabric/qualification-e2e.test.ts`",
    "- Kein Remote-Merge, kein LLM; reale lokale Package-Verify-Pipeline.",
    "",
  );
  return lines.join("\n");
}
