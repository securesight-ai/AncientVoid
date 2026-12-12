/**
 * EPIC-P112 T112.53 — Typen für PlanPatch-Validierung (N11 ≤400).
 */
import type { FabricOwnership } from "@ancientvoid/contracts";
import type { PlanPatch as PlanPatchT } from "@ancientvoid/contracts";
import type { FabricProjectRecord } from "./project-record.ts";
import type { FabricEvidenceRef } from "./evidence-index.ts";

export interface PlanPatchValidationContext {
  /** Root-Ownership (Grant); Factories dürfen nur Teilmengen tragen. */
  rootOwnership: FabricOwnership;
  /** Evidence-Index für Impact-Berechnung (optional). */
  evidence?: readonly FabricEvidenceRef[];
}

type PlanPatchRejectCode =
  | "schema"
  | "cas"
  | "terminal"
  | "unknown_factory"
  | "unknown_task"
  | "duplicate_id"
  | "req_drop"
  | "req_unknown"
  | "cycle"
  | "ownership"
  | "budget"
  | "split_partition"
  | "merge_invalid"
  | "dependency";

export interface PlanPatchValidationOk {
  ok: true;
  patch: PlanPatchT;
  projected: FabricProjectRecord;
  affectedFactoryIds: string[];
  affectedTaskIds: string[];
  /** Evidence-IDs, die nach Apply stale werden (inkl. Transitiv-Seeds). */
  invalidateEvidenceIds: string[];
}

export interface PlanPatchValidationErr {
  ok: false;
  code: PlanPatchRejectCode;
  reason: string;
}

export type PlanPatchValidationResult = PlanPatchValidationOk | PlanPatchValidationErr;
