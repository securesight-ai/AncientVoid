import { describe, expect, it } from "vitest";
import {
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  ProjectSpec,
  TaskSpec,
} from "@ancientvoid/contracts";
import {
  invalidateEvidenceTransitive,
  type FabricEvidenceRef,
} from "../../../src/features/fabric/domain/evidence-index.ts";
import { validatePlanPatch } from "../../../src/features/fabric/domain/plan-patch-validator.ts";
import {
  applyValidatedPlanPatch,
  FabricPlannerAdapter,
} from "../../../src/features/fabric/domain/planner.ts";
import {
  createFabricProjectRecord,
  FabricProjectRuntime,
} from "../../../src/features/fabric/domain/project-runtime.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = (sec = 0) => new Date(Date.UTC(2026, 11, 2, 3, 0, sec)).toISOString();

const budget = {
  maxActiveAgents: 4,
  maxRepairAttempts: 6,
  maxReplans: 2,
  maxRuntimeMinutes: 120,
  completionReserveMinutes: 10,
};

const rootOwnership = { write: ["src/**", "packages/**"], read: ["**"], resources: ["api.authentication"] };

function projectSpec(reqs = ["REQ-A-001", "REQ-B-001", "REQ-C-001"]) {
  return ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "project-demo",
    rootIntent: "PlanPatch demo",
    requirements: reqs,
    target: { repo: "/tmp/demo", baseSha: sha(1), targetRef: "main" },
    budget,
    policyRef: "p96-v1",
    acceptanceProfile: "default",
  });
}

function factory(
  id: string,
  deps: string[],
  reqs: string[],
  overrides: Partial<Parameters<typeof FactoryContract.parse>[0]> = {},
) {
  return FactoryContract.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    blueprint: "general-purpose",
    projectId: "project-demo",
    revision: 1,
    objective: `Factory ${id}`,
    requirements: reqs,
    ownership: { write: ["src/**"], read: ["**"], resources: [] },
    dependencies: deps,
    deliverables: ["implementation"],
    verification: { required: ["unit"] },
    budget: {
      maxActiveAgents: 2,
      maxRepairAttempts: 2,
      maxReplans: 1,
      maxRuntimeMinutes: 40,
      completionReserveMinutes: 0,
    },
    policyRef: "p96-v1",
    ...overrides,
  });
}

function task(id: string, factoryId: string, deps: string[], req: string) {
  return TaskSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id,
    factoryId,
    projectId: "project-demo",
    planRevision: 1,
    objective: `Task ${id}`,
    requirements: [req],
    dependsOn: deps,
  });
}

function baseRecord() {
  return createFabricProjectRecord({
    project: projectSpec(),
    factories: [
      factory("factory-a", [], ["REQ-A-001", "REQ-B-001"]),
      factory("factory-c", ["factory-a"], ["REQ-C-001"]),
    ],
    tasks: [
      task("task-a", "factory-a", [], "REQ-A-001"),
      task("task-b", "factory-a", ["task-a"], "REQ-B-001"),
      task("task-c", "factory-c", ["task-b"], "REQ-C-001"),
    ],
    planRevision: 4,
    at: at(0),
  });
}

function evidenceFixture(): FabricEvidenceRef[] {
  return [
    {
      id: "ev-a-unit",
      requirement: "REQ-A-001",
      factoryId: "factory-a",
      taskId: "task-a",
      result: "pass",
      dependsOn: [],
    },
    {
      id: "ev-b-unit",
      requirement: "REQ-B-001",
      factoryId: "factory-a",
      taskId: "task-b",
      result: "pass",
      dependsOn: ["ev-a-unit"],
    },
    {
      id: "ev-c-unit",
      requirement: "REQ-C-001",
      factoryId: "factory-c",
      taskId: "task-c",
      result: "pass",
      dependsOn: [],
    },
    {
      id: "ev-c-integ",
      requirement: "REQ-C-001",
      factoryId: "factory-c",
      taskId: "task-c",
      result: "pass",
      dependsOn: ["ev-c-unit", "ev-b-unit"],
    },
  ];
}

describe("EPIC-P96 T96.5: PlanPatch-Validator / Planner", () => {
  it("Q06: PlanPatch der Pflicht-REQ droppt wird abgelehnt", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactoryReassign({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      reason: "drop B",
      requirements: ["REQ-A-001"],
    });
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("req_drop");
      expect(result.reason).toMatch(/REQ-B-001/);
    }
  });

  it("Q07: Zyklus über factory.reassign wird abgelehnt", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactoryReassign({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      reason: "cycle",
      dependencies: ["factory-c"],
    });
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("cycle");
  });

  it("Q07: Budget-Überschreitung (Ownership/Agents) wird abgelehnt", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactoryAdd({
      expectedPlanRevision: 4,
      reason: "too many agents",
      factory: {
        id: "factory-d",
        blueprint: "backend",
        objective: "extra",
        requirements: ["REQ-A-001"],
        ownership: { write: ["src/**"], read: ["**"], resources: [] },
        dependencies: [],
        budget: {
          maxActiveAgents: 3,
          maxRepairAttempts: 1,
          maxReplans: 0,
          maxRuntimeMinutes: 10,
          completionReserveMinutes: 0,
        },
      },
    });
    // factory-a(2)+factory-c(2)+factory-d(3)=7 > project 4
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("budget");
  });

  it("Ownership außerhalb Root-Rechte wird abgelehnt", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactoryReassign({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      reason: "escape",
      ownership: { write: ["etc/**"], read: ["**"], resources: [] },
    });
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("ownership");
  });

  it("CAS: falsche expectedPlanRevision wird abgelehnt", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactorySplit({
      expectedPlanRevision: 3,
      factoryId: "factory-a",
      newFactories: ["authentication", "model-management"],
      reason: "stale revision",
    });
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("cas");
  });

  it("factory.split erhält REQs, partitioniert und ist azyklisch", () => {
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactorySplit({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      newFactories: ["authentication", "model-management"],
      reason: "Authentication complexity exceeds budget",
    });
    const result = validatePlanPatch(record, patch, { rootOwnership, evidence: evidenceFixture() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ids = result.projected.factories.map((f) => f.contract.id).sort();
    expect(ids).toEqual(["authentication", "factory-c", "model-management"]);
    const covered = new Set(result.projected.factories.flatMap((f) => f.contract.requirements));
    expect(covered.has("REQ-A-001")).toBe(true);
    expect(covered.has("REQ-B-001")).toBe(true);
    expect(covered.has("REQ-C-001")).toBe(true);
    const c = result.projected.factories.find((f) => f.contract.id === "factory-c")!;
    expect(c.contract.dependencies.sort()).toEqual(["authentication", "model-management"]);
    expect(result.invalidateEvidenceIds).toEqual(expect.arrayContaining(["ev-a-unit", "ev-b-unit"]));
    expect(result.invalidateEvidenceIds).not.toContain("ev-c-unit");
  });

  it("Q08: Reassign invalidiert nur betroffene Evidence (transitiv)", () => {
    const entries = evidenceFixture();
    const record = baseRecord();
    const patch = FabricPlannerAdapter.proposeFactoryReassign({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      reason: "narrow write",
      ownership: { write: ["src/auth/**"], read: ["**"], resources: [] },
    });
    const validated = validatePlanPatch(record, patch, { rootOwnership, evidence: entries });
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    // Seeds nur factory-a; ev-c-integ hängt transitiv an ev-b-unit.
    const inv = invalidateEvidenceTransitive(entries, new Set(validated.invalidateEvidenceIds));
    expect(inv.invalidatedIds).toEqual(expect.arrayContaining(["ev-a-unit", "ev-b-unit", "ev-c-integ"]));
    expect(inv.invalidatedIds).not.toContain("ev-c-unit");
    const cUnit = inv.entries.find((e) => e.id === "ev-c-unit")!;
    expect(cUnit.result).toBe("pass");
    const integ = inv.entries.find((e) => e.id === "ev-c-integ")!;
    expect(integ.result).toBe("stale");
  });

  it("Apply: bumpt Revision, drainet Leases, invalidiert Evidence", () => {
    const record = baseRecord();
    const runtime = new FabricProjectRuntime(record);
    runtime.setPhase("executing", at(1));
    runtime.setTaskStatus("task-a", "ready", at(1));
    const lease = runtime.acquireLease({
      taskId: "task-a",
      holderId: "worker-1",
      ttlMs: 60_000,
      at: at(2),
      leaseId: "lease-task-a-1",
    });
    expect(lease.ok).toBe(true);

    const patch = FabricPlannerAdapter.proposeFactorySplit({
      expectedPlanRevision: 4,
      factoryId: "factory-a",
      newFactories: ["authentication", "model-management"],
      reason: "split under load",
    });
    const applied = applyValidatedPlanPatch(runtime, patch, {
      rootOwnership,
      evidence: evidenceFixture(),
      at: at(3),
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.planRevision).toBe(5);
    expect(applied.drainedLeaseIds).toEqual(["lease-task-a-1"]);
    expect(applied.invalidatedEvidenceIds).toEqual(
      expect.arrayContaining(["ev-a-unit", "ev-b-unit", "ev-c-integ"]),
    );
    expect(applied.invalidatedEvidenceIds).not.toContain("ev-c-unit");
    const snap = runtime.snapshot();
    expect(snap.planRevision).toBe(5);
    expect(snap.factories.map((f) => f.contract.id).sort()).toEqual([
      "authentication",
      "factory-c",
      "model-management",
    ]);
  });

  it("factory.merge vereinigt REQs und erhält Projekt-Abdeckung", () => {
    const record = createFabricProjectRecord({
      project: projectSpec(["REQ-A-001", "REQ-B-001"]),
      factories: [
        factory("factory-a", [], ["REQ-A-001"]),
        factory("factory-b", [], ["REQ-B-001"]),
      ],
      tasks: [task("task-a", "factory-a", [], "REQ-A-001"), task("task-b", "factory-b", [], "REQ-B-001")],
      planRevision: 1,
      at: at(0),
    });
    const patch = FabricPlannerAdapter.proposeFactoryMerge({
      expectedPlanRevision: 1,
      factoryIds: ["factory-a", "factory-b"],
      intoFactoryId: "factory-a",
      reason: "collapse",
    });
    const result = validatePlanPatch(record, patch, { rootOwnership });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.projected.factories).toHaveLength(1);
    expect(result.projected.factories[0]!.contract.requirements.sort()).toEqual(["REQ-A-001", "REQ-B-001"]);
    expect(result.projected.tasks.every((t) => t.spec.factoryId === "factory-a")).toBe(true);
  });

  it("task.add + task.reassign: Deps und Factory-Zuordnung", () => {
    const record = baseRecord();
    const add = FabricPlannerAdapter.proposeTaskAdd({
      expectedPlanRevision: 4,
      reason: "follow-up",
      factoryId: "factory-c",
      task: {
        id: "task-d",
        objective: "docs",
        requirements: ["REQ-C-001"],
        dependsOn: ["task-c"],
      },
    });
    const added = validatePlanPatch(record, add, { rootOwnership });
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const runtime = new FabricProjectRuntime(added.projected);
    // projected already at revision 5
    const reassign = FabricPlannerAdapter.proposeTaskReassign({
      expectedPlanRevision: 5,
      reason: "move",
      taskId: "task-d",
      factoryId: "factory-a",
      dependsOn: ["task-a"],
    });
    // factory-a still exists in added.projected
    const moved = validatePlanPatch(runtime.snapshot(), reassign, { rootOwnership });
    // after split? No — factory-a still there
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const t = moved.projected.tasks.find((x) => x.spec.id === "task-d")!;
    expect(t.spec.factoryId).toBe("factory-a");
    expect(t.spec.dependsOn).toEqual(["task-a"]);
  });
});
