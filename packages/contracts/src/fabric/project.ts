import { z } from "zod";
import {
  AcId,
  FABRIC_SCHEMA_VERSION,
  FabricBudget,
  FabricId,
  FabricPromotion,
  FabricProvenanceProfile,
  FabricQualification,
  FabricRiskProfile,
  FabricSyncPolicy,
  GitSha,
  NfrId,
  ReqId,
} from "./common.ts";

/**
 * EPIC-P96 T96.2a / ADR-0143: Root-Intent eines Fabric-Projekts.
 * Pflicht-REQ/AC/NFR und Budgets sind geschützt; Organisation bleibt dynamisch.
 */

export const ProjectTarget = z
  .object({
    /** Absoluter oder registrierter Projektpfad / Repo-Root. */
    repo: z.string().min(1).max(4096),
    /** Ausgangs-Revision (Base-SHA) für den Lauf. */
    baseSha: GitSha,
    /** Zielbranch / geschützter Ref (ohne refs/heads/-Pflicht im Schema). */
    targetRef: z.string().min(1).max(200),
    environment: z.string().min(1).max(80).default("local"),
  })
  .strict();
export type ProjectTarget = z.infer<typeof ProjectTarget>;

export const ProjectSpec = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    rootIntent: z.string().min(1).max(8_000),
    requirements: z.array(ReqId).min(1).max(256),
    acceptanceCriteria: z.array(AcId).max(256).default([]),
    nfrs: z.array(NfrId).max(128).default([]),
    assumptions: z.array(z.string().min(1).max(500)).max(64).default([]),
    target: ProjectTarget,
    riskProfile: FabricRiskProfile.default("medium"),
    budget: FabricBudget,
    policyRef: z.string().min(1).max(120),
    acceptanceProfile: z.string().min(1).max(120),
    promotion: FabricPromotion.default("ask"),
    /** T96.9: Qualifikation; `automated` ohne Human-Shadow (AC-P96-9). */
    qualification: FabricQualification.default("automated"),
    provenanceProfile: FabricProvenanceProfile.default("required"),
    /** T96.13a: Remote-Sync getrennt von Capture-Profil. */
    syncPolicy: FabricSyncPolicy.default("local-only"),
  })
  .strict()
  .superRefine((spec, ctx) => {
    const ids = [...spec.requirements, ...spec.acceptanceCriteria, ...spec.nfrs];
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "REQ/AC/NFR-IDs müssen projektweit eindeutig sein" });
    }
  });
export type ProjectSpec = z.infer<typeof ProjectSpec>;
