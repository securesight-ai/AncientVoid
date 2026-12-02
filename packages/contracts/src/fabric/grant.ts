import { z } from "zod";
import {
  FABRIC_SCHEMA_VERSION,
  FabricBudget,
  FabricId,
  FabricOwnership,
  GitSha,
} from "./common.ts";

/**
 * EPIC-P96 T96.3 / ADR-0143: attenuierte Child-Grants und Root-Project-Grant.
 * Rechte sind Schnittmenge (nie Vereinigung); Builder bekommen keine Merge-/Secret-Caps.
 */

/** Aktionen, die ein Grant tragen darf — bewusst eng. */
export const FabricCapability = z.enum([
  "task.execute",
  "task.read",
  "evidence.produce",
  "workspace.write",
  "git.commit.taskref",
  "recovery.retry",
  "integration.merge",
  "policy.read",
  "verification.run",
]);
export type FabricCapability = z.infer<typeof FabricCapability>;

/**
 * Capabilities, die ein Builder-Grant nie erhält (AC-P96-8 / Q03 / Q18).
 * Evaluator-Secrets und Hidden-Fixtures sind keine grantbaren Capabilities.
 */
export const BUILDER_FORBIDDEN_CAPABILITIES = [
  "integration.merge",
] as const satisfies readonly FabricCapability[];

/**
 * Ownership-Globs/Ressourcen, die Builder nach der Schnittmenge zusätzlich verlieren
 * (AC-P96-8 / Q18) — auch wenn der Parent `**` trägt.
 */
export const BUILDER_FORBIDDEN_WRITE_GLOBS = [
  "hidden/fixtures/**",
  "hidden/fixtures/*",
  "**/hidden/fixtures/**",
] as const;

export const BUILDER_FORBIDDEN_RESOURCES = [
  "evaluator.secrets",
  "merge.token",
  "policy.write",
] as const;

/** Standard-Capabilities für Builder (ohne Merge). */
export const BUILDER_DEFAULT_CAPABILITIES = [
  "task.execute",
  "task.read",
  "evidence.produce",
  "workspace.write",
  "git.commit.taskref",
  "policy.read",
] as const satisfies readonly FabricCapability[];

export const FabricGrantRole = z.enum([
  "root",
  "builder",
  "recovery",
  "integration",
  "verification",
]);
export type FabricGrantRole = z.infer<typeof FabricGrantRole>;

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

export const FabricGrantTarget = z
  .object({
    repo: z.string().min(1).max(4096),
    targetRef: z.string().min(1).max(200),
    baseSha: GitSha.optional(),
  })
  .strict();
export type FabricGrantTarget = z.infer<typeof FabricGrantTarget>;

/** Einmalige Root-Autorisierung eines Projekts (Mensch / Automation am Allowlist-Projekt). */
export const RootProjectGrant = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    role: z.literal("root"),
    capabilities: z.array(FabricCapability).min(1).max(32),
    ownership: FabricOwnership,
    budget: FabricBudget,
    target: FabricGrantTarget,
    policyRef: z.string().min(1).max(120),
    issuedAt: IsoUtc,
    /** Root-Widerruf — propagiert auf Children. */
    revokedAt: IsoUtc.nullable().default(null),
  })
  .strict()
  .superRefine((grant, ctx) => {
    if (new Set(grant.capabilities).size !== grant.capabilities.length) {
      ctx.addIssue({ code: "custom", path: ["capabilities"], message: "doppelte Capabilities" });
    }
  });
export type RootProjectGrant = z.infer<typeof RootProjectGrant>;

/** Attenuierter Child-Grant: Schnittmenge aus Parent, Policy, Contract und Restbudget. */
export const ChildGrant = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    parentGrantId: FabricId,
    projectId: FabricId,
    factoryId: FabricId,
    taskId: FabricId.nullable().default(null),
    role: z.enum(["builder", "recovery", "integration", "verification"]),
    capabilities: z.array(FabricCapability).min(1).max(32),
    ownership: FabricOwnership,
    /** Reserviertes Budget-Slice (≤ Rest ohne Abschlussreserve, außer Completion-Rollen). */
    budget: FabricBudget,
    target: FabricGrantTarget,
    policyRef: z.string().min(1).max(120),
    contractRevision: z.number().int().positive(),
    issuedAt: IsoUtc,
    revokedAt: IsoUtc.nullable().default(null),
  })
  .strict()
  .superRefine((grant, ctx) => {
    if (new Set(grant.capabilities).size !== grant.capabilities.length) {
      ctx.addIssue({ code: "custom", path: ["capabilities"], message: "doppelte Capabilities" });
    }
    if (grant.role === "builder") {
      for (const forbidden of BUILDER_FORBIDDEN_CAPABILITIES) {
        if (grant.capabilities.includes(forbidden)) {
          ctx.addIssue({
            code: "custom",
            path: ["capabilities"],
            message: `Builder darf ${forbidden} nicht tragen`,
          });
        }
      }
    }
  });
export type ChildGrant = z.infer<typeof ChildGrant>;

export type FabricGrant = RootProjectGrant | ChildGrant;
