/**
 * EPIC-P112 T112.53 — PlanPatch-Mutation und Projektion.
 */
import {
  FactoryContract,
  TaskSpec,
  type FactoryContract as FactoryContractT,
  type PlanPatch as PlanPatchT,
  type TaskSpec as TaskSpecT,
} from "@ancientvoid/contracts";
import type { FabricProjectRecord } from "./project-record.ts";
import type { PlanPatchValidationErr } from "./plan-patch-types.ts";
import {
  cloneRecord,
  partitionReqs,
  rewriteFactoryDeps,
  splitBudget,
} from "./plan-patch-helpers.ts";

export { assertProtectedInvariants } from "./plan-patch-helpers.ts";

function applyFactoryAdd(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "factory.add" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  if (projected.factories.some((f) => f.contract.id === patch.factory.id)) {
    return { ok: false, code: "duplicate_id", reason: `Factory ${patch.factory.id} existiert bereits` };
  }
  const ownership = patch.factory.ownership ?? { write: [], read: ["**"], resources: [] };
  const budget = {
    maxActiveAgents: patch.factory.budget?.maxActiveAgents ?? 1,
    maxRepairAttempts: patch.factory.budget?.maxRepairAttempts ?? 0,
    maxReplans: patch.factory.budget?.maxReplans ?? 0,
    maxRuntimeMinutes: patch.factory.budget?.maxRuntimeMinutes ?? 1,
    completionReserveMinutes: patch.factory.budget?.completionReserveMinutes ?? 0,
  };
  let contract: FactoryContractT;
  try {
    contract = FactoryContract.parse({
      schemaVersion: 1,
      id: patch.factory.id,
      blueprint: patch.factory.blueprint,
      projectId: projected.project.id,
      revision: projected.planRevision + 1,
      objective: patch.factory.objective,
      requirements: patch.factory.requirements,
      ownership,
      dependencies: patch.factory.dependencies ?? [],
      deliverables: ["implementation"],
      verification: { required: ["unit"] },
      budget,
      policyRef: projected.project.policyRef,
    });
  } catch (err) {
    return { ok: false, code: "schema", reason: err instanceof Error ? err.message : "FactoryContract ungültig" };
  }
  projected.factories.push({ contract, status: "planned" });
  return { affectedFactoryIds: [contract.id], affectedTaskIds: [] };
}

function applyFactorySplit(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "factory.split" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  const srcIdx = projected.factories.findIndex((f) => f.contract.id === patch.factoryId);
  if (srcIdx < 0) {
    return { ok: false, code: "unknown_factory", reason: `Factory ${patch.factoryId} unbekannt` };
  }
  const src = projected.factories[srcIdx]!;
  const newIds = patch.newFactories;
  if (new Set(newIds).size !== newIds.length) {
    return { ok: false, code: "duplicate_id", reason: "newFactories nicht eindeutig" };
  }
  if (newIds.includes(patch.factoryId)) {
    return { ok: false, code: "duplicate_id", reason: "Split-Ziel darf Quell-ID nicht wiederverwenden" };
  }
  for (const id of newIds) {
    if (projected.factories.some((f) => f.contract.id === id)) {
      return { ok: false, code: "duplicate_id", reason: `Factory ${id} existiert bereits` };
    }
  }
  const parts = partitionReqs(src.contract.requirements, newIds.length);
  if (!parts) {
    return {
      ok: false,
      code: "split_partition",
      reason: `Split braucht ≥${newIds.length} REQs zur Partition (preserveRequirements)`,
    };
  }
  const budgets = splitBudget(src.contract.budget, newIds.length);
  const created: FactoryContractT[] = [];
  for (let i = 0; i < newIds.length; i++) {
    const id = newIds[i]!;
    created.push(
      FactoryContract.parse({
        ...src.contract,
        id,
        revision: projected.planRevision + 1,
        requirements: parts[i],
        dependencies: [...(src.contract.dependencies ?? [])],
        budget: budgets[i],
        objective: `${src.contract.objective} → ${id}`,
      }),
    );
  }
  projected.factories.splice(srcIdx, 1);
  for (const contract of created) {
    projected.factories.push({ contract, status: "planned" });
  }
  const removed = new Set([patch.factoryId]);
  for (const node of projected.factories) {
    if (newIds.includes(node.contract.id)) continue;
    node.contract = FactoryContract.parse({
      ...node.contract,
      revision: projected.planRevision + 1,
      dependencies: rewriteFactoryDeps(node.contract.dependencies ?? [], removed, newIds),
    });
  }
  const affectedTasks: string[] = [];
  // Tasks der Quelle: round-robin auf neue Factories; Spec-Revision anheben.
  const srcTasks = projected.tasks.filter((t) => t.spec.factoryId === patch.factoryId);
  srcTasks.forEach((node, i) => {
    const targetFactory = newIds[i % newIds.length]!;
    node.spec = TaskSpec.parse({
      ...node.spec,
      factoryId: targetFactory,
      planRevision: projected.planRevision + 1,
    });
    if (node.status === "succeeded" || node.status === "verifying") {
      node.status = "stale";
    }
    affectedTasks.push(node.spec.id);
  });
  return {
    affectedFactoryIds: [patch.factoryId, ...newIds],
    affectedTaskIds: affectedTasks,
  };
}

function applyFactoryMerge(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "factory.merge" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  const ids = patch.factoryIds;
  if (!ids.includes(patch.intoFactoryId)) {
    return { ok: false, code: "merge_invalid", reason: "intoFactoryId muss in factoryIds liegen" };
  }
  const nodes = ids.map((id) => projected.factories.find((f) => f.contract.id === id));
  if (nodes.some((n) => !n)) {
    return { ok: false, code: "unknown_factory", reason: "Merge: unbekannte Factory" };
  }
  const into = nodes.find((n) => n!.contract.id === patch.intoFactoryId)!;
  const reqs = new Set<string>();
  let maxAgents = 0;
  let maxRepairs = 0;
  let maxReplans = 0;
  let maxRuntime = 0;
  const deps = new Set<string>();
  for (const n of nodes) {
    for (const r of n!.contract.requirements) reqs.add(r);
    maxAgents = Math.max(maxAgents, n!.contract.budget.maxActiveAgents);
    maxRepairs = Math.max(maxRepairs, n!.contract.budget.maxRepairAttempts);
    maxReplans = Math.max(maxReplans, n!.contract.budget.maxReplans);
    maxRuntime = Math.max(maxRuntime, n!.contract.budget.maxRuntimeMinutes);
    for (const d of n!.contract.dependencies ?? []) {
      if (!ids.includes(d)) deps.add(d);
    }
  }
  into.contract = FactoryContract.parse({
    ...into.contract,
    revision: projected.planRevision + 1,
    requirements: [...reqs].sort(),
    dependencies: [...deps].sort(),
    budget: {
      maxActiveAgents: maxAgents,
      maxRepairAttempts: maxRepairs,
      maxReplans: maxReplans,
      maxRuntimeMinutes: maxRuntime,
      completionReserveMinutes: 0,
    },
  });
  into.status = into.status === "accepted" || into.status === "delivered" ? "planned" : into.status;
  const removed = new Set(ids.filter((id) => id !== patch.intoFactoryId));
  projected.factories = projected.factories.filter((f) => !removed.has(f.contract.id));
  for (const node of projected.factories) {
    if (node.contract.id === patch.intoFactoryId) continue;
    node.contract = FactoryContract.parse({
      ...node.contract,
      revision: projected.planRevision + 1,
      dependencies: rewriteFactoryDeps(node.contract.dependencies ?? [], removed, [patch.intoFactoryId]),
    });
  }
  const affectedTasks: string[] = [];
  for (const task of projected.tasks) {
    if (removed.has(task.spec.factoryId)) {
      task.spec = TaskSpec.parse({
        ...task.spec,
        factoryId: patch.intoFactoryId,
        planRevision: projected.planRevision + 1,
      });
      if (task.status === "succeeded" || task.status === "verifying") task.status = "stale";
      affectedTasks.push(task.spec.id);
    }
  }
  return { affectedFactoryIds: [...ids], affectedTaskIds: affectedTasks };
}

function applyFactoryReassign(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "factory.reassign" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  const node = projected.factories.find((f) => f.contract.id === patch.factoryId);
  if (!node) {
    return { ok: false, code: "unknown_factory", reason: `Factory ${patch.factoryId} unbekannt` };
  }
  node.contract = FactoryContract.parse({
    ...node.contract,
    revision: projected.planRevision + 1,
    ownership: patch.ownership ?? node.contract.ownership,
    dependencies: patch.dependencies ?? node.contract.dependencies,
    requirements: patch.requirements ?? node.contract.requirements,
  });
  if (node.status === "accepted" || node.status === "delivered") node.status = "planned";
  return { affectedFactoryIds: [patch.factoryId], affectedTaskIds: [] };
}

function applyTaskAdd(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "task.add" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  if (!projected.factories.some((f) => f.contract.id === patch.factoryId)) {
    return { ok: false, code: "unknown_factory", reason: `Factory ${patch.factoryId} unbekannt` };
  }
  if (projected.tasks.some((t) => t.spec.id === patch.task.id)) {
    return { ok: false, code: "duplicate_id", reason: `Task ${patch.task.id} existiert bereits` };
  }
  let spec: TaskSpecT;
  try {
    spec = TaskSpec.parse({
      schemaVersion: 1,
      id: patch.task.id,
      factoryId: patch.factoryId,
      projectId: projected.project.id,
      planRevision: projected.planRevision + 1,
      objective: patch.task.objective,
      requirements: patch.task.requirements,
      dependsOn: patch.task.dependsOn ?? [],
    });
  } catch (err) {
    return { ok: false, code: "schema", reason: err instanceof Error ? err.message : "TaskSpec ungültig" };
  }
  projected.tasks.push({
    spec,
    status: "pending",
    leaseId: null,
    lastFencingToken: null,
  });
  return { affectedFactoryIds: [patch.factoryId], affectedTaskIds: [spec.id] };
}

function applyTaskReassign(
  projected: FabricProjectRecord,
  patch: Extract<PlanPatchT, { type: "task.reassign" }>,
): PlanPatchValidationErr | { affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  const node = projected.tasks.find((t) => t.spec.id === patch.taskId);
  if (!node) {
    return { ok: false, code: "unknown_task", reason: `Task ${patch.taskId} unbekannt` };
  }
  const factoryId = patch.factoryId ?? node.spec.factoryId;
  if (!projected.factories.some((f) => f.contract.id === factoryId)) {
    return { ok: false, code: "unknown_factory", reason: `Factory ${factoryId} unbekannt` };
  }
  const prevFactory = node.spec.factoryId;
  node.spec = TaskSpec.parse({
    ...node.spec,
    factoryId,
    dependsOn: patch.dependsOn ?? node.spec.dependsOn,
    requirements: patch.requirements ?? node.spec.requirements,
    planRevision: projected.planRevision + 1,
  });
  if (node.status === "succeeded" || node.status === "verifying") node.status = "stale";
  const factories = new Set([prevFactory, factoryId]);
  return { affectedFactoryIds: [...factories], affectedTaskIds: [patch.taskId] };
}

type ApplyOk = { affectedFactoryIds: string[]; affectedTaskIds: string[] };

function applyPatchMut(
  projected: FabricProjectRecord,
  patch: PlanPatchT,
): PlanPatchValidationErr | ApplyOk {
  switch (patch.type) {
    case "factory.add":
      return applyFactoryAdd(projected, patch);
    case "factory.split":
      return applyFactorySplit(projected, patch);
    case "factory.merge":
      return applyFactoryMerge(projected, patch);
    case "factory.reassign":
      return applyFactoryReassign(projected, patch);
    case "task.add":
      return applyTaskAdd(projected, patch);
    case "task.reassign":
      return applyTaskReassign(projected, patch);
    default: {
      const _exhaustive: never = patch;
      return { ok: false, code: "schema", reason: `Unbekannter Patch-Typ ${String(_exhaustive)}` };
    }
  }
}

/** Projiziert einen Patch ohne Seiteneffekte (für Validator und Planner). */
function projectPlanPatch(
  record: FabricProjectRecord,
  patch: PlanPatchT,
): PlanPatchValidationErr | { projected: FabricProjectRecord; affectedFactoryIds: string[]; affectedTaskIds: string[] } {
  const projected = cloneRecord(record);
  const applied = applyPatchMut(projected, patch);
  if ("ok" in applied && applied.ok === false) return applied;
  const ok = applied as ApplyOk;
  projected.planRevision = record.planRevision + 1;
  projected.updatedAt = record.updatedAt;
  return { projected, ...ok };
}


export { projectPlanPatch };
