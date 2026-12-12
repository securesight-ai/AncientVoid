/**
 * EPIC-P96 T96.13a / P112 T112.54: Broker-Provenance-Validierung.
 */
import {
  ProvenanceManifest,
  ProvenanceValidation,
  type FabricProvenanceProfile,
  type FabricSyncPolicy,
  type ProvenanceManifest as ProvenanceManifestT,
  type ProvenanceValidation as ProvenanceValidationT,
  type ProvenanceValidationCode,
  FABRIC_SCHEMA_VERSION,
} from "@ancientvoid/contracts";
import type { ValidateProvenanceInput } from "./entire-adapter-types.ts";

function validation(partial: {
  ok: boolean;
  code: ProvenanceValidationCode;
  detail: string;
  captureStatus: ProvenanceManifestT["captureStatus"];
  syncStatus: ProvenanceManifestT["syncStatus"];
  provenancePresent: boolean;
  profile: FabricProvenanceProfile;
  syncPolicy: FabricSyncPolicy;
  recoverySuggested?: boolean;
  contractDigest?: string | null;
  baseSha?: string | null;
  candidateSha?: string | null;
  attemptId?: string | null;
}): ProvenanceValidationT {
  return ProvenanceValidation.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    recoverySuggested: false,
    contractDigest: null,
    baseSha: null,
    candidateSha: null,
    attemptId: null,
    ...partial,
  });
}

/**
 * Broker-Validierung: forged/stale Manifest abweisen; Profil nie stillschweigend
 * downgraden; Sync-Policy und Quarantäne ehrlich (AC-P96-12/13).
 */
export function validateProvenanceManifest(input: ValidateProvenanceInput): ProvenanceValidationT {
  const { expected, profile, syncPolicy } = input;

  if (input.profileOverride != null && input.profileOverride !== profile) {
    return validation({
      ok: false,
      code: "profile_downgrade",
      detail: `Stiller Profil-Wechsel verboten: Root=${profile}, Override=${input.profileOverride}`,
      captureStatus: "unavailable",
      syncStatus: "not-required",
      provenancePresent: false,
      profile,
      syncPolicy,
    });
  }

  const parsed = ProvenanceManifest.safeParse(input.proposed);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "schema";
    return validation({
      ok: false,
      code: "schema_invalid",
      detail: `ProvenanceManifest ungültig: ${msg}`,
      captureStatus: "unavailable",
      syncStatus: "not-required",
      provenancePresent: false,
      profile,
      syncPolicy,
      recoverySuggested: profile === "required",
    });
  }
  const m = parsed.data;

  const idMismatch =
    m.repoId !== expected.repoId ||
    m.projectId !== expected.projectId ||
    m.factoryId !== expected.factoryId ||
    m.taskId !== expected.taskId ||
    m.attemptId !== expected.attemptId;
  if (idMismatch) {
    return validation({
      ok: false,
      code: "forged_ids",
      detail: "Manifest-IDs weichen vom Broker-Kontext ab (forged)",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.planRevision !== expected.planRevision) {
    return validation({
      ok: false,
      code: "stale_revision",
      detail: `planRevision ${m.planRevision} ≠ erwartet ${expected.planRevision}`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.contractDigest !== expected.contractDigest) {
    return validation({
      ok: false,
      code: "stale_contract",
      detail: "contractDigest weicht ab (stale/forged)",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.baseSha !== expected.baseSha) {
    return validation({
      ok: false,
      code: "stale_sha",
      detail: `baseSha ${m.baseSha} ≠ erwartet ${expected.baseSha}`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (expected.candidateSha != null && m.candidateSha !== expected.candidateSha) {
    return validation({
      ok: false,
      code: "stale_sha",
      detail: `candidateSha weicht ab`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (expected.sessionIds && expected.sessionIds.length > 0) {
    const proposed = new Set(m.sessionIds);
    for (const sid of expected.sessionIds) {
      if (!proposed.has(sid)) {
        return validation({
          ok: false,
          code: "forged_ids",
          detail: `Session ${sid} fehlt im Manifest (Vermischung/Forge)`,
          captureStatus: m.captureStatus,
          syncStatus: m.syncStatus,
          provenancePresent: false,
          profile,
          syncPolicy,
          attemptId: m.attemptId,
          contractDigest: m.contractDigest,
          baseSha: m.baseSha,
          candidateSha: m.candidateSha,
        });
      }
    }
  }

  if (m.syncStatus === "quarantined") {
    return validation({
      ok: false,
      code: "quarantined",
      detail: "Sync quarantined — nie umgehen (AC-P96-13)",
      captureStatus: m.captureStatus,
      syncStatus: "quarantined",
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (syncPolicy === "local-only" && m.syncStatus === "verified-remote") {
    return validation({
      ok: false,
      code: "sync_policy_violation",
      detail: "syncPolicy=local-only verbietet verified-remote",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (syncPolicy === "private-required" && m.syncStatus !== "verified-remote") {
    return validation({
      ok: false,
      code: "sync_policy_violation",
      detail: "syncPolicy=private-required verlangt verified-remote vor Freigabe",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.captureStatus === "captured") {
    const resolved = new Set(expected.resolvedCheckpointIds ?? m.checkpointIds);
    const missing = m.checkpointIds.filter((id) => !resolved.has(id));
    if (m.checkpointIds.length === 0 || missing.length > 0) {
      return validation({
        ok: false,
        code: "checkpoint_missing",
        detail:
          m.checkpointIds.length === 0
            ? "captured ohne checkpointIds"
            : `Checkpoints nicht auflösbar: ${missing.join(",")}`,
        captureStatus: m.captureStatus,
        syncStatus: m.syncStatus,
        provenancePresent: false,
        profile,
        syncPolicy,
        recoverySuggested: profile === "required",
        attemptId: m.attemptId,
        contractDigest: m.contractDigest,
        baseSha: m.baseSha,
        candidateSha: m.candidateSha,
      });
    }
  }

  if (profile === "required") {
    if (m.captureStatus === "unavailable" || m.captureStatus === "pending") {
      return validation({
        ok: false,
        code: "capture_required_missing",
        detail: `provenanceProfile=required, captureStatus=${m.captureStatus}`,
        captureStatus: m.captureStatus,
        syncStatus: m.syncStatus,
        provenancePresent: false,
        profile,
        syncPolicy,
        recoverySuggested: true,
        attemptId: m.attemptId,
        contractDigest: m.contractDigest,
        baseSha: m.baseSha,
        candidateSha: m.candidateSha,
      });
    }
  }

  // best-effort: fehlende Capture transparent, Gates unverändert (kein Downgrade).
  const present =
    profile === "best-effort"
      ? true
      : m.captureStatus === "captured" || m.captureStatus === "not-applicable";

  return validation({
    ok: true,
    code: "ok",
    detail:
      profile === "best-effort" && (m.captureStatus === "unavailable" || m.captureStatus === "pending")
        ? `best-effort: Capture ${m.captureStatus} transparent dokumentiert`
        : "ProvenanceManifest gültig",
    captureStatus: m.captureStatus,
    syncStatus: m.syncStatus,
    provenancePresent: present,
    profile,
    syncPolicy,
    attemptId: m.attemptId,
    contractDigest: m.contractDigest,
    baseSha: m.baseSha,
    candidateSha: m.candidateSha,
  });
}

