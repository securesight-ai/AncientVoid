import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  GitSha,
  RequirementId,
} from "./common.ts";
import { EvidenceResult } from "./evidence.ts";
import { FabricGrantRole } from "./grant.ts";

/**
 * EPIC-P96 T96.7 / ADR-0143: Inner Oracle, Holdouts, Negativ-Fixtures und
 * Contract-Rand zum Factory-Schwesterplan **0058** (Vergleichs-Orakel).
 * AncientVoid ADR-0058 (Explorer) bleibt unberührt.
 *
 * Schema-Owner: `@ancientvoid/contracts`. Factory führt Orakel aus; Hub
 * konsumiert nur authentifizierte Evidence aus geschützter Trust-Domain.
 */

/** Getrennte Trust Domains — Builder mountet nie `protected-verification` (Konzept §7.1). */
export const FabricTrustDomain = z.enum([
  "builder-workspace",
  "protected-verification",
]);
export type FabricTrustDomain = z.infer<typeof FabricTrustDomain>;

export const OracleKind = z.enum([
  "deterministic",
  "comparison",
  "holdout",
  "negative-fixture",
  "llm-grader",
]);
export type OracleKind = z.infer<typeof OracleKind>;

/**
 * Vergleichs-Orakel 0058: Fixture-/Contract-Digests eingefroren vor Implementierung.
 * Hidden Fixtures und Evaluator-Secrets liegen nur in `protected-verification`.
 */
export const ComparisonOracleSpec = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    version: z.string().min(1).max(80),
    kind: OracleKind,
    requirement: RequirementId,
    trustDomain: FabricTrustDomain,
    /** Digest der geschützten Fixture-/Szenario-Eingabe (nicht im Builder-Workspace). */
    fixtureDigest: ContentDigest,
    contractDigest: ContentDigest,
    /** Optional: erwarteter Ausgabe-Digest für deterministische Vergleiche. */
    expectedDigest: ContentDigest.nullable().default(null),
    /** Rubrik nur für `llm-grader`; sonst null. */
    rubricDigest: ContentDigest.nullable().default(null),
    /** Schwesterplan-Referenz (Factory 0058); leer = Hub-lokal. */
    sisterPlanRef: z.string().min(1).max(120).default("factory-0058-comparison-oracle"),
    frozenAt: z.iso.datetime(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.kind === "llm-grader" && v.rubricDigest === null) {
      ctx.addIssue({
        code: "custom",
        message: "llm-grader braucht rubricDigest",
        path: ["rubricDigest"],
      });
    }
    if (
      (v.kind === "holdout" || v.kind === "comparison" || v.kind === "negative-fixture") &&
      v.trustDomain !== "protected-verification"
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Holdout/Comparison/Negativ brauchen protected-verification",
        path: ["trustDomain"],
      });
    }
  });
export type ComparisonOracleSpec = z.infer<typeof ComparisonOracleSpec>;

/** Holdout: Anforderung bekannt, konkrete Eingabe dem Builder verborgen. */
export const HoldoutScenario = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    oracleId: FabricId,
    requirement: RequirementId,
    inputDigest: ContentDigest,
    trustDomain: z.literal("protected-verification"),
    frozenAt: z.iso.datetime(),
    mandatory: z.boolean().default(true),
  })
  .strict();
export type HoldoutScenario = z.infer<typeof HoldoutScenario>;

/** Negativfälle, die den Verifier selbst prüfen (PM96-2 / Q12/Q18). */
export const NegativFixtureKind = z.enum([
  "manipulated_evidence",
  "incomplete_evidence",
  "builder_self_attest",
  "hidden_fixture_leak",
  "stale_as_pass",
  "unknown_as_pass",
  "evaluator_secret_exposure",
]);
export type NegativFixtureKind = z.infer<typeof NegativFixtureKind>;

export const EvidenceProducerRejectCode = z.enum([
  "ok",
  "trust_domain_violation",
  "builder_hidden_fixtures",
  "builder_forbidden_resource",
  "builder_self_attest",
  "untrusted_runner",
  "incomplete_observation",
  "oracle_mismatch",
  "sha_mismatch",
  "holdout_missing",
  "holdout_failed",
  "negativ_expected_reject",
  "manipulated_result",
  "stale_or_unknown_mandatory",
  "missing_capability",
]);
export type EvidenceProducerRejectCode = z.infer<typeof EvidenceProducerRejectCode>;

export const NegativFixture = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    kind: NegativFixtureKind,
    oracleId: FabricId,
    requirement: RequirementId,
    /** Code, den der Producer bei diesem Fixture liefern muss. */
    expectedRejectCode: EvidenceProducerRejectCode,
    detail: z.string().max(500).default(""),
  })
  .strict();
export type NegativFixture = z.infer<typeof NegativFixture>;

/** Beobachtung eines Orakel-Laufs (noch keine Evidence). */
export const OracleRunObservation = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    oracleId: FabricId,
    oracleVersion: z.string().min(1).max(80),
    requirement: RequirementId,
    result: EvidenceResult,
    inputDigest: ContentDigest,
    contractDigest: ContentDigest,
    baseSha: GitSha,
    candidateSha: GitSha,
    toolchainDigest: ContentDigest,
    environmentDigest: ContentDigest,
    runnerId: z.string().min(1).max(120),
    /** Rolle des Produzenten — Builder darf keine protected Evidence attestieren. */
    producerRole: FabricGrantRole,
    durationMs: z.number().int().nonnegative().max(86_400_000),
    artifactDigest: ContentDigest.nullable().default(null),
    recordedAt: z.iso.datetime(),
  })
  .strict();
export type OracleRunObservation = z.infer<typeof OracleRunObservation>;

export const EvidenceProducerVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: EvidenceProducerRejectCode,
    detail: z.string().max(2_000),
    evidenceId: FabricId.nullable().default(null),
    requirement: RequirementId.nullable().default(null),
  })
  .strict();
export type EvidenceProducerVerdict = z.infer<typeof EvidenceProducerVerdict>;

export const HoldoutBatchVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    code: EvidenceProducerRejectCode,
    detail: z.string().max(2_000),
    satisfied: z.array(FabricId).max(256).default([]),
    blocked: z.array(FabricId).max(256).default([]),
  })
  .strict();
export type HoldoutBatchVerdict = z.infer<typeof HoldoutBatchVerdict>;

export const NegativFixtureBatchVerdict = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    ok: z.boolean(),
    detail: z.string().max(2_000),
    passed: z.array(FabricId).max(256).default([]),
    failed: z.array(FabricId).max(256).default([]),
  })
  .strict();
export type NegativFixtureBatchVerdict = z.infer<typeof NegativFixtureBatchVerdict>;
