import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricBlueprint,
  FabricBudget,
  FabricId,
  FabricOwnership,
  GitSha,
  ReqId,
} from "./common.ts";
import { Evidence } from "./evidence.ts";

/**
 * EPIC-P96 T96.2a / ADR-0143: Factory-Vertrag, TaskSpec und FactoryResult.
 * Eine Factory darf die Implementierung wählen, nicht den Vertrag selbst lockern.
 */

export const FactoryContract = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    blueprint: FabricBlueprint,
    projectId: FabricId,
    revision: z.number().int().positive(),
    objective: z.string().min(1).max(4_000),
    requirements: z.array(ReqId).min(1).max(128),
    ownership: FabricOwnership,
    /** Abhängigkeiten zu anderen Factory-/Artefakt-IDs. */
    dependencies: z.array(FabricId).max(64).default([]),
    deliverables: z.array(z.string().min(1).max(80)).min(1).max(32),
    verification: z
      .object({
        required: z.array(z.string().min(1).max(80)).min(1).max(32),
      })
      .strict(),
    budget: FabricBudget,
    policyRef: z.string().min(1).max(120),
  })
  .strict()
  .superRefine((contract, ctx) => {
    if (contract.dependencies.includes(contract.id)) {
      ctx.addIssue({ code: "custom", path: ["dependencies"], message: "Factory darf nicht von sich selbst abhängen" });
    }
    if (new Set(contract.requirements).size !== contract.requirements.length) {
      ctx.addIssue({ code: "custom", path: ["requirements"], message: "doppelte REQ-IDs" });
    }
  });
export type FactoryContract = z.infer<typeof FactoryContract>;

/** Atomare Arbeitseinheit unter einem FactoryContract (Lease-/Attempt-Träger). */
export const TaskSpec = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    factoryId: FabricId,
    projectId: FabricId,
    planRevision: z.number().int().positive(),
    objective: z.string().min(1).max(4_000),
    requirements: z.array(ReqId).min(1).max(64),
    dependsOn: z.array(FabricId).max(32).default([]),
    ownership: FabricOwnership.optional(),
    budget: FabricBudget.partial().optional(),
  })
  .strict()
  .superRefine((task, ctx) => {
    if (task.dependsOn.includes(task.id)) {
      ctx.addIssue({ code: "custom", path: ["dependsOn"], message: "Task darf nicht von sich selbst abhängen" });
    }
  });
export type TaskSpec = z.infer<typeof TaskSpec>;

export const FactoryResultStatus = z.enum([
  "delivered",
  "verified",
  "failed",
  "blocked",
  "cancelled",
]);
export type FactoryResultStatus = z.infer<typeof FactoryResultStatus>;

/**
 * Ergebnis einer Factory: `verified` nur mit authentifizierter Evidence.
 * Inline-Evidence oder Digests — nie Agenten-Selbstauskunft als alleiniger Beleg.
 */
export const FactoryResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    factoryId: FabricId,
    projectId: FabricId,
    planRevision: z.number().int().positive(),
    contractDigest: ContentDigest,
    status: FactoryResultStatus,
    candidateSha: GitSha.nullable().default(null),
    evidence: z.array(Evidence).max(256).default([]),
    evidenceDigests: z.array(ContentDigest).max(256).default([]),
    note: z.string().max(2_000).nullable().default(null),
  })
  .strict()
  .superRefine((result, ctx) => {
    if (result.status === "verified") {
      if (result.candidateSha === null) {
        ctx.addIssue({ code: "custom", path: ["candidateSha"], message: "verified braucht candidateSha" });
      }
      if (result.evidence.length === 0 && result.evidenceDigests.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["evidence"],
          message: "verified braucht Evidence oder evidenceDigests",
        });
      }
      for (const [i, ev] of result.evidence.entries()) {
        if (ev.result !== "pass") {
          ctx.addIssue({
            code: "custom",
            path: ["evidence", i, "result"],
            message: "verified darf nur pass-Evidence tragen (stale/unknown/fail blockieren)",
          });
        }
      }
    }
  });
export type FactoryResult = z.infer<typeof FactoryResult>;
