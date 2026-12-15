import { FABRIC_SCHEMA_VERSION, FactoryContract, ProjectSpec, TaskSpec, type QualificationScenarioResult as QualificationScenarioResultT, type QualificationTopology } from "@ancientvoid/contracts";
import { FabricIntegrationController, buildCombinedCandidate, type ConstituentOffer } from "../../../../src/features/fabric/application/integration-controller.ts";
import type { FabricProjectRuntime} from "../../../../src/features/fabric/domain/project-runtime.ts";
import { createFabricProjectRecord, type FabricProjectRecord } from "../../../../src/features/fabric/domain/project-runtime.ts";
import { finalizeShadow } from "../../../../src/features/fabric/domain/shadow.ts";
import { QualificationWorkspace, type QualificationFixtureMode } from "./qualification-fixture.ts";
import type { ScenarioCtx} from "./qualification-e2e.helpers.ts";
import { INTEGRATION_CAPS, QUAL_TRUSTED_RUNNERS, assertRealSha, budget, evidencePass } from "./qualification-e2e.helpers.ts";

export function integrateHappy(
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

export function multiPackagePlan(input: {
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

export function openWorkspace(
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
