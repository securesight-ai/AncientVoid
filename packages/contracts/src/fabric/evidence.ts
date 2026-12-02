import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  GitSha,
  RequirementId,
} from "./common.ts";

/**
 * EPIC-P96 T96.2a / ADR-0143: authentifizierte Evidence aus Runnern.
 * `stale` / `unknown` sind nie ein Pass für Pflichtkriterien (AC-P96-5).
 */

export const EvidenceResult = z.enum(["pass", "fail", "unknown", "stale"]);
export type EvidenceResult = z.infer<typeof EvidenceResult>;

export const Evidence = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    id: FabricId,
    requirement: RequirementId,
    oracle: FabricId,
    oracleVersion: z.string().min(1).max(80),
    result: EvidenceResult,
    inputDigest: ContentDigest,
    contractDigest: ContentDigest,
    baseSha: GitSha,
    candidateSha: GitSha,
    toolchainDigest: ContentDigest,
    environmentDigest: ContentDigest,
    /** Vertrauenswürdige Runner-Identität (kein Agent-Selbstzeugnis). */
    runnerId: z.string().min(1).max(120),
    durationMs: z.number().int().nonnegative().max(86_400_000),
    artifactDigest: ContentDigest.nullable().default(null),
    recordedAt: z.iso.datetime(),
  })
  .strict();
export type Evidence = z.infer<typeof Evidence>;
