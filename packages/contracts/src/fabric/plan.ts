import { z } from "zod";
import {
  FABRIC_SCHEMA_VERSION,
  FabricBlueprint,
  FabricBudget,
  FabricId,
  FabricOwnership,
  ReqId,
} from "./common.ts";

/**
 * EPIC-P96 T96.2a / ADR-0143: PlanPatch ist nur ein Vorschlag.
 * Deterministische Validierung (REQ, Zyklen, Budget, Rechte) folgt in T96.5.
 */

const PlanPatchBase = z.object({
  schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
  /** Compare-and-Swap gegen die aktuelle Graphrevision. */
  expectedPlanRevision: z.number().int().nonnegative(),
  reason: z.string().min(1).max(1_000),
});

/** Neue Factory im Graph (add). */
const FactoryAddPatch = PlanPatchBase.extend({
  type: z.literal("factory.add"),
  factory: z
    .object({
      id: FabricId,
      blueprint: FabricBlueprint,
      objective: z.string().min(1).max(4_000),
      requirements: z.array(ReqId).min(1).max(128),
      ownership: FabricOwnership.optional(),
      dependencies: z.array(FabricId).max(64).default([]),
      budget: FabricBudget.partial().optional(),
    })
    .strict(),
}).strict();

/** Split einer bestehenden Factory in neue Factories (Konzept §5). */
const FactorySplitPatch = PlanPatchBase.extend({
  type: z.literal("factory.split"),
  factoryId: FabricId,
  newFactories: z.array(FabricId).min(2).max(16),
  preserveRequirements: z.literal(true),
}).strict();

/** Zusammenführung mehrerer Factories. */
const FactoryMergePatch = PlanPatchBase.extend({
  type: z.literal("factory.merge"),
  factoryIds: z.array(FabricId).min(2).max(16),
  intoFactoryId: FabricId,
  preserveRequirements: z.literal(true),
}).strict();

/** Ownership / Abhängigkeiten neu zuweisen. */
const FactoryReassignPatch = PlanPatchBase.extend({
  type: z.literal("factory.reassign"),
  factoryId: FabricId,
  ownership: FabricOwnership.optional(),
  dependencies: z.array(FabricId).max(64).optional(),
  requirements: z.array(ReqId).min(1).max(128).optional(),
}).strict();

/** Task zum Graph hinzufügen. */
const TaskAddPatch = PlanPatchBase.extend({
  type: z.literal("task.add"),
  factoryId: FabricId,
  task: z
    .object({
      id: FabricId,
      objective: z.string().min(1).max(4_000),
      requirements: z.array(ReqId).min(1).max(64),
      dependsOn: z.array(FabricId).max(32).default([]),
    })
    .strict(),
}).strict();

/** Task einer anderen Factory / anderen Abhängigkeiten zuordnen. */
const TaskReassignPatch = PlanPatchBase.extend({
  type: z.literal("task.reassign"),
  taskId: FabricId,
  factoryId: FabricId.optional(),
  dependsOn: z.array(FabricId).max(32).optional(),
  requirements: z.array(ReqId).min(1).max(64).optional(),
}).strict();

export const PlanPatch = z.discriminatedUnion("type", [
  FactoryAddPatch,
  FactorySplitPatch,
  FactoryMergePatch,
  FactoryReassignPatch,
  TaskAddPatch,
  TaskReassignPatch,
]);
export type PlanPatch = z.infer<typeof PlanPatch>;

export const PlanPatchType = z.enum([
  "factory.add",
  "factory.split",
  "factory.merge",
  "factory.reassign",
  "task.add",
  "task.reassign",
]);
export type PlanPatchType = z.infer<typeof PlanPatchType>;
