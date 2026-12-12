/**
 * EPIC-P96 T96.10a / P112 T112.55: Fingerprint-Digests und Seed-Bau.
 */
import { createHash } from "node:crypto";
import {
  FABRIC_SCHEMA_VERSION,
  FailureFingerprint,
  type FailureCategory,
  type FailureFingerprint as FailureFingerprintT,
  type FingerprintRegistryEntry as FingerprintRegistryEntryT,
  type RecoveryAction,
  type VerificationGate,
} from "@ancientvoid/contracts";
import type { FabricHash } from "../application/ports.ts";

/** Standard-Hash über node:crypto — Composition kann später einen anderen Hafen reichen. */
const defaultFabricHash: FabricHash = {
  digest(value: unknown): `sha256:${string}` {
    const payload = JSON.stringify(value);
    return `sha256:${createHash("sha256").update(payload, "utf8").digest("hex")}`;
  },
};

export interface FingerprintSeed {
  category: FailureCategory;
  gate: VerificationGate;
  normalizedFailure: string;
  contractRevision: number;
  scopeId: string;
  projectId: string;
  recordedAt: string;
  oracleId?: string | null;
  errorCode?: string | null;
  component?: string | null;
  dependencyVersion?: string | null;
  baseSha?: string | null;
  candidateSha?: string | null;
}

function digestOf(parts: unknown, hash: FabricHash = defaultFabricHash): `sha256:${string}` {
  return hash.digest(parts);
}

/** Volatile Reste aus Fehlertexten entfernen (Timestamps, UUIDs, absolute Pfade). */
export function normalizeFailureText(raw: string): string {
  return raw
    .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, "<ts>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b[0-9a-f]{40}\b/gi, "<sha>")
    .replace(/\/(?:home|tmp|var|mnt)\/[^\s:]+/g, "<path>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

export function computeExactDigest(seed: FingerprintSeed): `sha256:${string}` {
  return digestOf({
    v: FABRIC_SCHEMA_VERSION,
    kind: "exact",
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure: normalizeFailureText(seed.normalizedFailure),
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    baseSha: seed.baseSha ?? null,
    candidateSha: seed.candidateSha ?? null,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
  });
}

/** Gruppierung ohne Base/Candidate-SHA — gleiche Störung über Attempts hinweg. */
export function computeGroupingDigest(seed: FingerprintSeed): `sha256:${string}` {
  return digestOf({
    v: FABRIC_SCHEMA_VERSION,
    kind: "group",
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure: normalizeFailureText(seed.normalizedFailure),
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
  });
}

export function buildFailureFingerprint(seed: FingerprintSeed): FailureFingerprintT {
  const normalizedFailure = normalizeFailureText(seed.normalizedFailure);
  return FailureFingerprint.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    exactDigest: computeExactDigest({ ...seed, normalizedFailure }),
    groupingDigest: computeGroupingDigest({ ...seed, normalizedFailure }),
    category: seed.category,
    gate: seed.gate,
    oracleId: seed.oracleId ?? null,
    errorCode: seed.errorCode ?? null,
    component: seed.component ?? null,
    normalizedFailure,
    dependencyVersion: seed.dependencyVersion ?? null,
    contractRevision: seed.contractRevision,
    baseSha: seed.baseSha ?? null,
    candidateSha: seed.candidateSha ?? null,
    scopeId: seed.scopeId,
    projectId: seed.projectId,
    recordedAt: seed.recordedAt,
  });
}

/** Q11 / AC-P96-10: Fingerprint ist nie ein Skip von Pflichtgates. */
export function fingerprintSkipsMandatoryGates(
  _entry: FingerprintRegistryEntryT | null | undefined,
): false {
  return false;
}

/** Nach Retry/Repair/Recover/Replan immer unabhängig erneut prüfen. */
export function requiresReverification(action: RecoveryAction): boolean {
  return action !== "block";
}
