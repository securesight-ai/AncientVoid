/**
 * EPIC-P96 T96.5 / ADR-0143 / Konzept §5: deterministischer PlanPatch-Validator.
 * Prüft CAS, Pflicht-REQ, Zyklen, Ownership, Budget; berechnet Evidence-Seeds.
 * Kein LLM — nur Grapharithmetik.
 *
 * EPIC-P112 T112.53: Apply/Invarianten in plan-patch-apply.ts (N11 ≤400).
 */
import { PlanPatch } from "@ancientvoid/contracts";
import {
  evidenceSeedsForScope,
} from "./evidence-index.ts";
import type { FabricProjectRecord } from "./project-record.ts";
import {
  assertProtectedInvariants,
  projectPlanPatch,
} from "./plan-patch-apply.ts";
import type {
  PlanPatchValidationContext,
  PlanPatchValidationResult,
} from "./plan-patch-types.ts";

export type {
  PlanPatchValidationContext,
  PlanPatchValidationResult,
} from "./plan-patch-types.ts";

/**
 * Deterministische Validierung eines PlanPatch gegen den aktuellen Projektzustand.
 */
export function validatePlanPatch(
  record: FabricProjectRecord,
  rawPatch: unknown,
  ctx: PlanPatchValidationContext,
): PlanPatchValidationResult {
  const parsed = PlanPatch.safeParse(rawPatch);
  if (!parsed.success) {
    return { ok: false, code: "schema", reason: parsed.error.issues[0]?.message ?? "PlanPatch ungültig" };
  }
  const patch = parsed.data;
  if (patch.expectedPlanRevision !== record.planRevision) {
    return {
      ok: false,
      code: "cas",
      reason: `CAS: expectedPlanRevision=${patch.expectedPlanRevision}, aktuell=${record.planRevision}`,
    };
  }
  const terminal = new Set([
    "completed",
    "shadowed",
    "blocked",
    "failed",
    "cancelled",
    "budget_exhausted",
  ]);
  if (terminal.has(record.phase)) {
    return { ok: false, code: "terminal", reason: `Projekt ist terminal (${record.phase})` };
  }

  const projectedResult = projectPlanPatch(record, patch);
  if ("ok" in projectedResult && projectedResult.ok === false) return projectedResult;
  const { projected, affectedFactoryIds, affectedTaskIds } = projectedResult as {
    projected: FabricProjectRecord;
    affectedFactoryIds: string[];
    affectedTaskIds: string[];
  };

  const inv = assertProtectedInvariants(record, projected, ctx.rootOwnership);
  if (inv) return inv;

  const factorySet = new Set(affectedFactoryIds);
  const taskSet = new Set(affectedTaskIds);
  const seeds = evidenceSeedsForScope(ctx.evidence ?? [], {
    factoryIds: factorySet,
    taskIds: taskSet,
  });

  return {
    ok: true,
    patch,
    projected,
    affectedFactoryIds: [...factorySet].sort(),
    affectedTaskIds: [...taskSet].sort(),
    invalidateEvidenceIds: [...seeds].sort(),
  };
}
