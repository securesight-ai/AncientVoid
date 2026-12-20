import { z } from "zod";
import {
  AcId,
  FABRIC_SCHEMA_VERSION,
  FabricBlueprint,
  FabricBudget,
  FabricId,
  FabricOwnership,
  FabricPromotion,
  FabricProvenanceProfile,
  FabricQualification,
  FabricRiskProfile,
  FabricSyncPolicy,
  NfrId,
  ReqId,
} from "./common.ts";

/**
 * EPIC-P96 T96.14 S1 / ADR-0143 Nachtrag 20.12.2026: der Auftrag, mit dem ein Mensch über
 * `POST /api/fabric/projects` ein Fabric-Projekt anlegt.
 *
 * Was der Client **nicht** liefert (der Hub setzt es, ein Client-Wert wird abgelehnt):
 * `baseSha` (aus dem Repo gelesen), `projectId` (aus dem Idempotency-Key), `policyRef`, `planRevision`.
 */

/** Factory im Plan — ohne `projectId`/`revision`/`policyRef`: die setzt der Hub. */
export const IntentFactory = z
  .object({
    id: FabricId,
    blueprint: FabricBlueprint,
    objective: z.string().min(1).max(4_000),
    requirements: z.array(ReqId).min(1).max(128),
    ownership: FabricOwnership,
    dependencies: z.array(FabricId).max(64).default([]),
    deliverables: z.array(z.string().min(1).max(80)).min(1).max(32),
    verification: z.object({ required: z.array(z.string().min(1).max(80)).min(1).max(32) }).strict(),
    budget: FabricBudget,
  })
  .strict();
export type IntentFactory = z.infer<typeof IntentFactory>;

/** Task im Plan — ohne `projectId`/`planRevision`. */
export const IntentTask = z
  .object({
    id: FabricId,
    factoryId: FabricId,
    objective: z.string().min(1).max(4_000),
    requirements: z.array(ReqId).min(1).max(64),
    dependsOn: z.array(FabricId).max(32).default([]),
    ownership: FabricOwnership.optional(),
    budget: FabricBudget.partial().optional(),
  })
  .strict();
export type IntentTask = z.infer<typeof IntentTask>;

/** Auswertung (T96.14 §10): Läufe gleicher Aufgabe sind vergleichbar markiert. */
export const FabricMeasurementLabel = z
  .object({
    label: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/, "label: slug [a-z][a-z0-9-]{0,63}"),
    /** Dieser Lauf ist die Baseline (Ein-Knoten-Plan) zu einem anderen Lauf — oder umgekehrt: er vergleicht sich gegen ihn. */
    baselineOf: FabricId.optional(),
    seed: z.number().int().min(0).max(2 ** 31 - 1).optional(),
  })
  .strict();
export type FabricMeasurementLabel = z.infer<typeof FabricMeasurementLabel>;

export const FabricProjectIntent = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    rootIntent: z.string().min(1).max(8_000),
    requirements: z.array(ReqId).min(1).max(256),
    acceptanceCriteria: z.array(AcId).max(256).default([]),
    nfrs: z.array(NfrId).max(128).default([]),
    assumptions: z.array(z.string().min(1).max(500)).max(64).default([]),
    target: z
      .object({
        /** Projekt wie in `darkFactory.projects` (Pfad oder Name); der Hub prüft die Allowlist. */
        project: z.string().min(1).max(4096),
        targetRef: z.string().min(1).max(200),
        environment: z.string().min(1).max(80).default("local"),
      })
      .strict(),
    riskProfile: FabricRiskProfile.default("medium"),
    budget: FabricBudget,
    acceptanceProfile: z.string().min(1).max(120),
    promotion: FabricPromotion.default("ask"),
    qualification: FabricQualification.default("automated"),
    provenanceProfile: FabricProvenanceProfile.default("required"),
    syncPolicy: FabricSyncPolicy.default("local-only"),
    /** Ohne Plan legt der Hub einen Ein-Knoten-Plan an (T96.2b). */
    plan: z
      .object({
        factories: z.array(IntentFactory).min(1).max(32),
        tasks: z.array(IntentTask).min(1).max(256),
      })
      .strict()
      .optional(),
    measurement: FabricMeasurementLabel.optional(),
  })
  .strict()
  .superRefine((intent, ctx) => {
    const ids = [...intent.requirements, ...intent.acceptanceCriteria, ...intent.nfrs];
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "REQ/AC/NFR-IDs müssen eindeutig sein" });
    }
    const plan = intent.plan;
    if (!plan) return;
    const factoryIds = new Set(plan.factories.map((f) => f.id));
    if (factoryIds.size !== plan.factories.length) {
      ctx.addIssue({ code: "custom", path: ["plan", "factories"], message: "doppelte Factory-IDs" });
    }
    const taskIds = new Set(plan.tasks.map((t) => t.id));
    if (taskIds.size !== plan.tasks.length) {
      ctx.addIssue({ code: "custom", path: ["plan", "tasks"], message: "doppelte Task-IDs" });
    }
    const known = new Set(intent.requirements);
    const covered = new Set<string>();
    for (const [i, task] of plan.tasks.entries()) {
      if (!factoryIds.has(task.factoryId)) {
        ctx.addIssue({ code: "custom", path: ["plan", "tasks", i, "factoryId"], message: `unbekannte Factory ${task.factoryId}` });
      }
      for (const dep of task.dependsOn) {
        if (dep === task.id || !taskIds.has(dep)) {
          ctx.addIssue({ code: "custom", path: ["plan", "tasks", i, "dependsOn"], message: `ungültige Abhängigkeit ${dep}` });
        }
      }
      for (const req of task.requirements) {
        if (!known.has(req)) ctx.addIssue({ code: "custom", path: ["plan", "tasks", i, "requirements"], message: `unbekannte REQ ${req}` });
        covered.add(req);
      }
    }
    for (const [i, factory] of plan.factories.entries()) {
      for (const dep of factory.dependencies) {
        if (dep === factory.id || !factoryIds.has(dep)) {
          ctx.addIssue({ code: "custom", path: ["plan", "factories", i, "dependencies"], message: `ungültige Abhängigkeit ${dep}` });
        }
      }
    }
    const missing = intent.requirements.filter((r) => !covered.has(r));
    if (missing.length > 0) {
      ctx.addIssue({ code: "custom", path: ["plan", "tasks"], message: `Pflicht-REQ ohne Task: ${missing.slice(0, 5).join(", ")}` });
    }
  });
export type FabricProjectIntent = z.infer<typeof FabricProjectIntent>;
