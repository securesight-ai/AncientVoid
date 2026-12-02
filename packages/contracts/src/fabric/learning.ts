import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  RequirementId,
} from "./common.ts";
import { FailureCategory, VerificationGate } from "./fingerprint.ts";

/**
 * EPIC-P96 T96.10b / ADR-0143: evidenzbasierte Lernsätze (Konzept §9.1).
 * Schema-Owner: `@ancientvoid/contracts`. Factory erzeugt Lernsätze aus
 * Evidence/Recovery; Hub/`skills:curate` konsumiert sie. Globale Policy
 * ändert sich nie automatisch (AC-P96-10 / Q22).
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Memory-Ebene (Konzept §9.1). */
export const LearningMemoryScope = z.enum([
  "task",
  "factory",
  "project",
  "global",
]);
export type LearningMemoryScope = z.infer<typeof LearningMemoryScope>;

/**
 * Autorisierung für Regelübernahme.
 * `human_authorized` ist die einzige Freigabe für globale Policy/Skills.
 */
export const LearningAuthorization = z.enum([
  "none",
  "project_local",
  "human_authorized",
]);
export type LearningAuthorization = z.infer<typeof LearningAuthorization>;

/** Klassifikation analog skills:curate (P72). */
export const LearningClassification = z.enum([
  "deterministic",
  "probabilistic",
]);
export type LearningClassification = z.infer<typeof LearningClassification>;

/**
 * Lernsatz: Ursache, Entscheidungen, Evidence, Vorher/Nachher, Regelvorschlag.
 * `skipsMandatoryGates` ist Schema-literal false (Q11 bleibt erhalten).
 * `mutatesGlobalPolicy` ist Schema-literal false — Apply braucht separaten ADR-Pfad.
 */
export const LearningLesson = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    projectId: FabricId,
    scope: LearningMemoryScope,
    classification: LearningClassification,
    cause: z.string().min(1).max(500),
    decisions: z.array(z.string().min(1).max(500)).max(20).default([]),
    evidenceIds: z.array(FabricId).min(1).max(32),
    requirement: RequirementId.nullable().default(null),
    fingerprintId: FabricId.nullable().default(null),
    groupingDigest: ContentDigest.nullable().default(null),
    category: FailureCategory.nullable().default(null),
    gate: VerificationGate.nullable().default(null),
    before: z.string().min(1).max(500),
    after: z.string().min(1).max(500),
    ruleSuggestion: z.string().min(1).max(500).nullable().default(null),
    authorization: LearningAuthorization.default("none"),
    /** Immer false: Lernsatz ist kein Gate-Waiver. */
    skipsMandatoryGates: z.literal(false),
    /** Immer false am Artefakt; globale Mutation nur über separaten Human/ADR-Pfad. */
    mutatesGlobalPolicy: z.literal(false),
    recordedAt: IsoUtc,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.scope === "global" && v.authorization === "project_local") {
      ctx.addIssue({
        code: "custom",
        message: "global scope braucht none oder human_authorized",
        path: ["authorization"],
      });
    }
  });
export type LearningLesson = z.infer<typeof LearningLesson>;

/** Feed für `skills:curate --lessons` (JSON-Datei). */
export const LearningCurateFeed = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    source: z.literal("fabric-evidence"),
    projectId: FabricId.nullable().default(null),
    lessons: z.array(LearningLesson).max(64),
    generatedAt: IsoUtc,
  })
  .strict();
export type LearningCurateFeed = z.infer<typeof LearningCurateFeed>;

export const LearningApplyCode = z.enum([
  "accepted_local",
  "proposal_only",
  "rejected_global_auto",
  "rejected_missing_evidence",
  "rejected_gate_waiver",
  "rejected_policy_mutation",
]);
export type LearningApplyCode = z.infer<typeof LearningApplyCode>;

/**
 * Ergebnis einer Apply-/Feed-Entscheidung.
 * `mutatesGlobalPolicy` bleibt false, solange kein Human/ADR freigibt.
 */
export const LearningApplyVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: LearningApplyCode,
    lessonId: FabricId.nullable().default(null),
    detail: z.string().min(1).max(500),
    /** Explizit: automatischer Pfad ändert nie globale Policy. */
    mutatesGlobalPolicy: z.literal(false),
    /** true → skills:curate schreibt nur unter proposals/, nie Skill-/Policy-Diff. */
    proposalOnly: z.boolean(),
  })
  .strict();
export type LearningApplyVerdict = z.infer<typeof LearningApplyVerdict>;
