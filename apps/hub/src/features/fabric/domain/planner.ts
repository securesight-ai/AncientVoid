import type { PlanPatch as PlanPatchT } from "@ancientvoid/contracts";
import {
  invalidateEvidenceTransitive,
  type FabricEvidenceRef,
} from "./evidence-index.ts";
import {
  validatePlanPatch,
  type PlanPatchValidationContext,
  type PlanPatchValidationResult,
} from "./plan-patch-validator.ts";
import type { FabricProjectRecord } from "./project-runtime.ts";
import type { FabricProjectRuntime } from "./project-runtime.ts";
import type { FabricRecordWriter } from "./record-writer.ts";

/**
 * EPIC-P96 T96.5: Planner-Adapter — PlanPatch vorschlagen/anwenden.
 * LLM liefert höchstens den Vorschlag; Autorisierung ist immer deterministisch.
 */

export interface ApplyPlanPatchOptions {
  rootOwnership: PlanPatchValidationContext["rootOwnership"];
  evidence?: FabricEvidenceRef[];
  /** Wenn gesetzt: nach Mutation speichern. */
  store?: FabricRecordWriter;
  at: string;
}

export interface ApplyPlanPatchOk {
  ok: true;
  record: FabricProjectRecord;
  planRevision: number;
  drainedLeaseIds: string[];
  evidence: FabricEvidenceRef[];
  invalidatedEvidenceIds: string[];
  affectedFactoryIds: string[];
  affectedTaskIds: string[];
}

export type ApplyPlanPatchResult = ApplyPlanPatchOk | { ok: false; code: string; reason: string };

const ACTIVE_LEASE_TASK = new Set(["leased", "running"]);

/**
 * Validiert und wendet einen PlanPatch atomar an:
 * CAS → Graphmutation → Lease-Drain betroffener Tasks → Evidence stale (transitiv).
 */
export function applyValidatedPlanPatch(
  runtime: FabricProjectRuntime,
  rawPatch: unknown,
  opts: ApplyPlanPatchOptions,
): ApplyPlanPatchResult {
  const before = runtime.snapshot();
  const validationCtx: PlanPatchValidationContext = { rootOwnership: opts.rootOwnership };
  if (opts.evidence) validationCtx.evidence = opts.evidence;
  const validated = validatePlanPatch(before, rawPatch, validationCtx);
  if (!validated.ok) {
    return { ok: false, code: validated.code, reason: validated.reason };
  }

  const projected = validated.projected;
  projected.updatedAt = opts.at;
  if (projected.phase === "admitted") projected.phase = "planning";

  // Laufende Leases auf betroffenen Tasks drainen (Fencing über revoke).
  const affectedTasks = new Set(validated.affectedTaskIds);
  // Tasks unter betroffenen Factories ebenfalls, falls nicht schon gelistet.
  for (const t of before.tasks) {
    if (validated.affectedFactoryIds.includes(t.spec.factoryId)) affectedTasks.add(t.spec.id);
  }
  const drainedLeaseIds: string[] = [];
  for (const lease of projected.leases) {
    if (lease.revokedAt) continue;
    if (!affectedTasks.has(lease.taskId)) continue;
    lease.revokedAt = opts.at;
    drainedLeaseIds.push(lease.id);
    const node = projected.tasks.find((t) => t.spec.id === lease.taskId);
    if (node && ACTIVE_LEASE_TASK.has(node.status)) {
      node.status = "stale";
      node.leaseId = null;
    }
  }

  const seedIds = new Set(validated.invalidateEvidenceIds);
  // Nach Apply: auch Evidence der (jetzt umgezogenen) betroffenen Tasks/Factories.
  for (const e of opts.evidence ?? []) {
    if (validated.affectedFactoryIds.includes(e.factoryId)) seedIds.add(e.id);
    if (e.taskId && affectedTasks.has(e.taskId)) seedIds.add(e.id);
  }
  const inv = invalidateEvidenceTransitive(opts.evidence ?? [], seedIds);

  runtime.replace(projected);
  if (opts.store) opts.store.put(runtime.snapshot());

  return {
    ok: true,
    record: runtime.snapshot(),
    planRevision: projected.planRevision,
    drainedLeaseIds: drainedLeaseIds.sort(),
    evidence: inv.entries,
    invalidatedEvidenceIds: inv.invalidatedIds,
    affectedFactoryIds: validated.affectedFactoryIds,
    affectedTaskIds: [...affectedTasks].sort(),
  };
}

/** Nur validieren, ohne Apply (für Shadow/Preview). */
export function previewPlanPatch(
  record: FabricProjectRecord,
  rawPatch: unknown,
  ctx: PlanPatchValidationContext,
): PlanPatchValidationResult {
  return validatePlanPatch(record, rawPatch, ctx);
}

/** Deterministische Patch-Vorschläge (ohne LLM) — Adapter-Hilfen für Tests/Controller. */
export const FabricPlannerAdapter = {
  validate: validatePlanPatch,
  preview: previewPlanPatch,
  apply: applyValidatedPlanPatch,

  proposeFactorySplit(input: {
    expectedPlanRevision: number;
    factoryId: string;
    newFactories: readonly string[];
    reason: string;
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "factory.split",
      expectedPlanRevision: input.expectedPlanRevision,
      factoryId: input.factoryId,
      newFactories: [...input.newFactories],
      preserveRequirements: true,
      reason: input.reason,
    };
  },

  proposeFactoryReassign(input: {
    expectedPlanRevision: number;
    factoryId: string;
    reason: string;
    ownership?: Extract<PlanPatchT, { type: "factory.reassign" }>["ownership"];
    dependencies?: string[];
    requirements?: string[];
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "factory.reassign",
      expectedPlanRevision: input.expectedPlanRevision,
      factoryId: input.factoryId,
      reason: input.reason,
      ownership: input.ownership,
      dependencies: input.dependencies,
      requirements: input.requirements,
    };
  },

  proposeFactoryMerge(input: {
    expectedPlanRevision: number;
    factoryIds: readonly string[];
    intoFactoryId: string;
    reason: string;
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "factory.merge",
      expectedPlanRevision: input.expectedPlanRevision,
      factoryIds: [...input.factoryIds],
      intoFactoryId: input.intoFactoryId,
      preserveRequirements: true,
      reason: input.reason,
    };
  },

  proposeFactoryAdd(input: {
    expectedPlanRevision: number;
    reason: string;
    factory: Extract<PlanPatchT, { type: "factory.add" }>["factory"];
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "factory.add",
      expectedPlanRevision: input.expectedPlanRevision,
      reason: input.reason,
      factory: input.factory,
    };
  },

  proposeTaskAdd(input: {
    expectedPlanRevision: number;
    reason: string;
    factoryId: string;
    task: Extract<PlanPatchT, { type: "task.add" }>["task"];
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "task.add",
      expectedPlanRevision: input.expectedPlanRevision,
      reason: input.reason,
      factoryId: input.factoryId,
      task: input.task,
    };
  },

  proposeTaskReassign(input: {
    expectedPlanRevision: number;
    reason: string;
    taskId: string;
    factoryId?: string;
    dependsOn?: string[];
    requirements?: string[];
  }): PlanPatchT {
    return {
      schemaVersion: 1,
      type: "task.reassign",
      expectedPlanRevision: input.expectedPlanRevision,
      reason: input.reason,
      taskId: input.taskId,
      factoryId: input.factoryId,
      dependsOn: input.dependsOn,
      requirements: input.requirements,
    };
  },
} as const;
