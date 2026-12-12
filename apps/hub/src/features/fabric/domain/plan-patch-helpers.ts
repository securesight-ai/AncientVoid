/**
 * EPIC-P112 T112.53 — Hilfsfunktionen für PlanPatch-Invarianten.
 */
import {
  type FabricBudget,
  type FabricOwnership,
  type FactoryContract as FactoryContractT,
} from "@ancientvoid/contracts";
import {
  factoryDependencyGraph,
  hasCycle,
  taskDependencyGraph,
} from "./dag.ts";
import { pathCoveredBy } from "./ownership.ts";
import type { FabricProjectRecord } from "./project-record.ts";
import type { PlanPatchValidationErr } from "./plan-patch-types.ts";

function cloneRecord(record: FabricProjectRecord): FabricProjectRecord {
  return structuredClone(record);
}

function coveredReqs(factories: readonly { contract: FactoryContractT }[]): Set<string> {
  const out = new Set<string>();
  for (const f of factories) {
    for (const r of f.contract.requirements) out.add(r);
  }
  return out;
}

function projectMandatoryReqs(record: FabricProjectRecord): Set<string> {
  return new Set(record.project.requirements);
}

function ownershipWithinRoot(child: FabricOwnership, root: FabricOwnership): boolean {
  for (const w of child.write) {
    if (!pathCoveredBy(w, root.write)) return false;
  }
  for (const r of child.read) {
    if (!pathCoveredBy(r, root.read)) return false;
  }
  if (root.resources.length > 0) {
    const allowed = new Set(root.resources);
    for (const res of child.resources) {
      if (!allowed.has(res)) return false;
    }
  }
  return true;
}

function budgetWithin(child: FabricBudget, parent: FabricBudget): boolean {
  return (
    child.maxActiveAgents <= parent.maxActiveAgents &&
    child.maxRepairAttempts <= parent.maxRepairAttempts &&
    child.maxReplans <= parent.maxReplans &&
    child.maxRuntimeMinutes <= parent.maxRuntimeMinutes &&
    (child.completionReserveMinutes ?? 0) <= (parent.completionReserveMinutes ?? 0)
  );
}

function sumAgents(factories: readonly { contract: FactoryContractT }[]): number {
  return factories.reduce((n, f) => n + f.contract.budget.maxActiveAgents, 0);
}

function partitionReqs(reqs: readonly string[], buckets: number): string[][] | null {
  if (buckets < 2) return null;
  if (reqs.length < buckets) return null;
  const sorted = [...reqs].sort();
  const parts: string[][] = Array.from({ length: buckets }, () => []);
  sorted.forEach((r, i) => {
    parts[i % buckets]!.push(r);
  });
  if (parts.some((p) => p.length === 0)) return null;
  return parts;
}

function splitBudget(source: FabricBudget, parts: number): FabricBudget[] {
  const agentsBase = Math.floor(source.maxActiveAgents / parts);
  const agentsRem = source.maxActiveAgents % parts;
  const repairsBase = Math.floor(source.maxRepairAttempts / parts);
  const replansBase = Math.floor(source.maxReplans / parts);
  const runtimeBase = Math.floor(source.maxRuntimeMinutes / parts);
  const runtimeRem = source.maxRuntimeMinutes % parts;
  return Array.from({ length: parts }, (_, i) => ({
    // Schema-Minimum 1; Summe wird gegen Projektbudget geprüft (Q07).
    maxActiveAgents: Math.max(1, agentsBase + (i < agentsRem ? 1 : 0)),
    maxRepairAttempts: repairsBase,
    maxReplans: replansBase,
    maxRuntimeMinutes: Math.max(1, runtimeBase + (i < runtimeRem ? 1 : 0)),
    completionReserveMinutes: 0,
  }));
}

function rewriteFactoryDeps(
  deps: readonly string[],
  removed: ReadonlySet<string>,
  replacements: readonly string[],
): string[] {
  const out: string[] = [];
  for (const d of deps) {
    if (removed.has(d)) {
      for (const r of replacements) {
        if (!out.includes(r)) out.push(r);
      }
    } else if (!out.includes(d)) {
      out.push(d);
    }
  }
  return out;
}

function assertGraph(projected: FabricProjectRecord): PlanPatchValidationErr | null {
  const factories = projected.factories.map((f) => f.contract);
  const tasks = projected.tasks.map((t) => t.spec);
  const factoryIds = new Set(factories.map((f) => f.id));
  const taskIds = new Set(tasks.map((t) => t.id));
  if (factoryIds.size !== factories.length) {
    return { ok: false, code: "duplicate_id", reason: "Factory-IDs nicht eindeutig" };
  }
  if (taskIds.size !== tasks.length) {
    return { ok: false, code: "duplicate_id", reason: "Task-IDs nicht eindeutig" };
  }
  for (const f of factories) {
    for (const d of f.dependencies ?? []) {
      if (!factoryIds.has(d)) {
        return { ok: false, code: "dependency", reason: `Factory ${f.id}: unbekannte Dependency ${d}` };
      }
    }
  }
  for (const t of tasks) {
    if (!factoryIds.has(t.factoryId)) {
      return { ok: false, code: "unknown_factory", reason: `Task ${t.id}: unbekannte Factory ${t.factoryId}` };
    }
    for (const d of t.dependsOn ?? []) {
      if (!taskIds.has(d)) {
        return { ok: false, code: "dependency", reason: `Task ${t.id}: unbekannte Dependency ${d}` };
      }
    }
  }
  if (hasCycle(factoryDependencyGraph(factories))) {
    return { ok: false, code: "cycle", reason: "Factory-DAG enthält einen Zyklus" };
  }
  if (hasCycle(taskDependencyGraph(tasks))) {
    return { ok: false, code: "cycle", reason: "Task-DAG enthält einen Zyklus" };
  }
  return null;
}

function assertProtectedInvariants(
  before: FabricProjectRecord,
  after: FabricProjectRecord,
  rootOwnership: FabricOwnership,
): PlanPatchValidationErr | null {
  const mandatory = projectMandatoryReqs(before);
  const covered = coveredReqs(after.factories);
  for (const req of mandatory) {
    if (!covered.has(req)) {
      return { ok: false, code: "req_drop", reason: `Pflicht-REQ ${req} fehlt nach PlanPatch (Q06)` };
    }
  }
  for (const f of after.factories) {
    for (const req of f.contract.requirements) {
      if (!mandatory.has(req)) {
        return {
          ok: false,
          code: "req_unknown",
          reason: `REQ ${req} ist nicht in ProjectSpec.requirements (keine Scope-Erweiterung)`,
        };
      }
    }
    if (!ownershipWithinRoot(f.contract.ownership, rootOwnership)) {
      return {
        ok: false,
        code: "ownership",
        reason: `Factory ${f.contract.id}: Ownership überschreitet Root-Rechte`,
      };
    }
    if (!budgetWithin(f.contract.budget, after.project.budget)) {
      return {
        ok: false,
        code: "budget",
        reason: `Factory ${f.contract.id}: Budget überschreitet Projektbudget`,
      };
    }
  }
  if (sumAgents(after.factories) > after.project.budget.maxActiveAgents) {
    return {
      ok: false,
      code: "budget",
      reason: `Summe maxActiveAgents (${sumAgents(after.factories)}) > Projekt (${after.project.budget.maxActiveAgents})`,
    };
  }
  return assertGraph(after);
}


export {
  cloneRecord,
  coveredReqs,
  projectMandatoryReqs,
  ownershipWithinRoot,
  budgetWithin,
  sumAgents,
  partitionReqs,
  splitBudget,
  rewriteFactoryDeps,
  assertGraph,
  assertProtectedInvariants,
};
