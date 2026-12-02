import { z } from "zod";
import {
  FABRIC_SCHEMA_VERSION,
  FabricId,
  FabricPromotion,
  FabricQualification,
  GitSha,
  RequirementId,
} from "./common.ts";

/**
 * EPIC-P96 T96.9 / ADR-0143: Shadow-Verdict, Parität, Watch und Qualifikation.
 * `promotion:shadowed` erzeugt Verdict/PR laut Policy, nie Merge (AC-P96-9 / Q20).
 */

const IsoUtc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/, "ISO-8601 UTC");

/** Entscheidung eines Orakels / einer Referenz in einem Shadow-Vergleich. */
export const ShadowDecision = z.enum(["merge", "block", "unknown"]);
export type ShadowDecision = z.infer<typeof ShadowDecision>;

/**
 * Payload für `loop.verdict` (K5-tauglich). Factory-/Shadow-Urteil vor Promotion.
 */
export const LoopVerdictNote = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    kind: z.literal("loop.verdict"),
    projectId: FabricId,
    candidateSha: GitSha.nullable().default(null),
    decision: ShadowDecision,
    promotion: FabricPromotion,
    detail: z.string().max(500),
    at: IsoUtc,
  })
  .strict();
export type LoopVerdictNote = z.infer<typeof LoopVerdictNote>;

/**
 * Payload für `loop.shadow` — Paritätsbericht + Watch-Status.
 * Merge- und Block-Übereinstimmung getrennt (Konzept §8).
 */
export const LoopShadowNote = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    kind: z.literal("loop.shadow"),
    projectId: FabricId,
    candidateSha: GitSha.nullable().default(null),
    mergeAgreement: z.boolean(),
    blockAgreement: z.boolean(),
    unknownCount: z.number().int().min(0).max(256),
    invalidatedByRevert: z.boolean().default(false),
    watchUntil: IsoUtc.nullable().default(null),
    watchComplete: z.boolean().default(true),
    detail: z.string().max(500),
    at: IsoUtc,
  })
  .strict();
export type LoopShadowNote = z.infer<typeof LoopShadowNote>;

/** Ein Paar Kandidat vs. Referenz für Paritätsauswertung. */
export const ShadowParityPair = z
  .object({
    id: z.string().min(1).max(120),
    candidate: ShadowDecision,
    reference: ShadowDecision,
    /** Nachträglicher Revert / Nachtrag invalidiert den Beleg. */
    reverted: z.boolean().default(false),
  })
  .strict();
export type ShadowParityPair = z.infer<typeof ShadowParityPair>;

export const ShadowParityReport = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    projectId: FabricId,
    pairs: z.array(ShadowParityPair).max(256).default([]),
    mergeAgreement: z.boolean(),
    blockAgreement: z.boolean(),
    unknownIds: z.array(z.string().min(1).max(120)).max(256).default([]),
    invalidatedIds: z.array(z.string().min(1).max(120)).max(256).default([]),
    at: IsoUtc,
  })
  .strict();
export type ShadowParityReport = z.infer<typeof ShadowParityReport>;

/** Watch-Frist nach Shadow-PR (kein Merge während/danach). */
export const ShadowWatch = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    projectId: FabricId,
    startedAt: IsoUtc,
    watchUntil: IsoUtc,
    complete: z.boolean(),
  })
  .strict();
export type ShadowWatch = z.infer<typeof ShadowWatch>;

/** Fixture-Ergebnis für automatisierte Qualifikation (ohne Human-Shadow). */
export const QualificationFixtureResult = z
  .object({
    id: z.string().min(1).max(120),
    /** Kategorie: repräsentativ / negativ / robustheit / false-approve / restart / policy. */
    category: z.enum([
      "representative",
      "negative",
      "robustness",
      "false-approve",
      "restart",
      "policy",
    ]),
    passed: z.boolean(),
    detail: z.string().max(300).default(""),
  })
  .strict();
export type QualificationFixtureResult = z.infer<typeof QualificationFixtureResult>;

export const QualificationProfile = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    mode: FabricQualification,
    /** Pflicht-Kategorien für `automated` / `both`. */
    requiredCategories: z
      .array(
        z.enum([
          "representative",
          "negative",
          "robustness",
          "false-approve",
          "restart",
          "policy",
        ]),
      )
      .min(1)
      .max(8)
      .default(["representative", "negative", "robustness", "false-approve", "restart", "policy"]),
  })
  .strict();
export type QualificationProfile = z.infer<typeof QualificationProfile>;

export const QualificationVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    mode: FabricQualification,
    /** Human-Shadow nötig? Bei `automated`/`none` immer false. */
    requiresHumanShadow: z.boolean(),
    passedCategories: z.array(z.string().min(1).max(40)).max(8).default([]),
    failedCategories: z.array(z.string().min(1).max(40)).max(8).default([]),
    missingCategories: z.array(z.string().min(1).max(40)).max(8).default([]),
    detail: z.string().max(500),
  })
  .strict();
export type QualificationVerdict = z.infer<typeof QualificationVerdict>;

/**
 * Legacy-`darkFactory.merge` → Fabric-Promotion (Q21).
 * Explizites `promotion` gewinnt; sonst mappt `merge:false` → shadowed, `true` → auto.
 */
export const LegacyDarkMergeMigration = z
  .object({
    merge: z.boolean().optional(),
    promotion: FabricPromotion.optional(),
  })
  .strict();
export type LegacyDarkMergeMigration = z.infer<typeof LegacyDarkMergeMigration>;

export const ShadowFinalizeResult = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    status: z.literal("shadowed"),
    merged: z.literal(false),
    projectId: FabricId,
    candidateSha: GitSha.nullable().default(null),
    prUrl: z.string().max(500).nullable().default(null),
    verdict: LoopVerdictNote,
    shadow: LoopShadowNote,
    qualification: QualificationVerdict.nullable().default(null),
    satisfied: z.array(RequirementId).max(256).default([]),
    at: IsoUtc,
  })
  .strict();
export type ShadowFinalizeResult = z.infer<typeof ShadowFinalizeResult>;
