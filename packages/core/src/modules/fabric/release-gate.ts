import {
  FABRIC_SCHEMA_VERSION,
  ReleaseGateVerdict,
  type Evidence,
  type FabricCapability,
  type FabricGrantRole,
  type IntegrationCandidate,
  type ProjectSpec,
  type ProvenanceValidation,
  type ReleaseGateCode,
  type ReleaseGateVerdict as ReleaseGateVerdictT,
  type SyncStatus,
} from "@ancientvoid/contracts";
import { provenanceValidationToReleaseCode } from "./entire-adapter.ts";
import { isTrustedRunner } from "./evidence-producer.ts";

/**
 * EPIC-P96 T96.8: deterministisches Release-Gate auf dem kombinierten Kandidaten.
 * stale/unknown/fail/fehlende Evidence blockieren Pflichtkriterien (AC-P96-5/6).
 * Builder ohne `integration.merge` promoten nie (AC-P96-8 / Q03).
 * T96.13a: ProvenanceValidation + Sync-Policy (AC-P96-12/13).
 */

export interface ReleaseGateActor {
  role: FabricGrantRole;
  capabilities: readonly FabricCapability[];
}

export interface EvaluateReleaseGateInput {
  project: ProjectSpec;
  candidate: IntegrationCandidate;
  evidence: readonly Evidence[];
  /** Aktueller Tip des Zielbranchs — Drift invalidiert (Q15). */
  observedTargetSha: string;
  actor: ReleaseGateActor;
  /**
   * Provenance-Presence für `required`-Profil (T96.13a).
   * `undefined` = noch nicht geprüft (Gate überspringt Provenance).
   * `false` bei required blockiert Promotion.
   * Wird von `provenanceValidation` überschrieben, falls gesetzt.
   */
  provenancePresent?: boolean;
  /** Broker-Validierung (forged/stale/quarantine/sync) — bevorzugter Pfad. */
  provenanceValidation?: ProvenanceValidation;
  /** Beobachteter Sync-Status (private-required braucht verified-remote). */
  syncStatus?: SyncStatus;
  cancelled?: boolean;
  /** T96.15: Runner-Allowlist des Hub für Evidence — ohne Liste gelten die vertrauten Präfixe wie im Producer. */
  trustedRunnerIds?: readonly string[];
}

function verdict(partial: {
  ok: boolean;
  code: ReleaseGateCode;
  detail: string;
  satisfied?: string[];
  blocked?: string[];
  candidateSha?: string | null;
}): ReleaseGateVerdictT {
  return ReleaseGateVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    satisfied: [],
    blocked: [],
    candidateSha: null,
    ...partial,
  });
}

function mandatoryIds(project: ProjectSpec): string[] {
  return [...project.requirements, ...project.acceptanceCriteria, ...project.nfrs];
}

/**
 * Evidence je Requirement auf dem kombinierten SHA. T96.15 (PM96-2): ein `fail` auf demselben
 * Kandidaten schlägt jedes `pass` — gleicher SHA heißt gleicher Code, ein Fix erzeugt einen neuen
 * Kandidaten. Sonst pass > stale > unknown.
 */
function pickEvidence(
  evidence: readonly Evidence[],
  requirement: string,
  candidateSha: string,
): Evidence | undefined {
  const matches = evidence.filter(
    (e) => e.requirement === requirement && e.candidateSha === candidateSha,
  );
  if (matches.length === 0) return undefined;
  const failed = matches.find((e) => e.result === "fail");
  if (failed) return failed;
  const rank = (r: Evidence["result"]): number =>
    r === "pass" ? 0 : r === "fail" ? 1 : r === "stale" ? 2 : 3;
  return [...matches].sort((a, b) => rank(a.result) - rank(b.result))[0];
}

function codeForResult(result: Evidence["result"]): ReleaseGateCode {
  if (result === "fail") return "evidence_fail";
  if (result === "stale") return "evidence_stale";
  if (result === "unknown") return "evidence_unknown";
  return "ok";
}

/**
 * Prüft Freigabe für Merge/Promotion. `ok:true` nur bei `code:"ok"`.
 * Shadow/`ask` enden ohne Merge-Freigabe (T96.9 nutzt shadowed separat).
 */
export function evaluateReleaseGate(input: EvaluateReleaseGateInput): ReleaseGateVerdictT {
  const { project, candidate, evidence, observedTargetSha, actor } = input;
  const candidateSha = candidate.combinedSha;

  if (input.cancelled) {
    return verdict({
      ok: false,
      code: "cancelled",
      detail: "Projekt ist cancelled — keine Promotion",
      candidateSha,
    });
  }

  if (actor.role === "builder") {
    return verdict({
      ok: false,
      code: "builder_promotion_forbidden",
      detail: "Builder dürfen nicht promoten (kein Merge-Token)",
      candidateSha,
    });
  }

  if (!actor.capabilities.includes("integration.merge")) {
    return verdict({
      ok: false,
      code: "missing_capability",
      detail: "Grant trägt integration.merge nicht",
      candidateSha,
    });
  }

  if (project.promotion === "shadowed") {
    return verdict({
      ok: false,
      code: "promotion_shadowed",
      detail: "Shadow-Promotion merged nie (AC-P96-9)",
      candidateSha,
    });
  }

  if (project.promotion === "ask") {
    return verdict({
      ok: false,
      code: "promotion_ask",
      detail: "promotion:ask — automatische Freigabe verweigert",
      candidateSha,
    });
  }

  if (observedTargetSha !== candidate.baseSha) {
    return verdict({
      ok: false,
      code: "target_drift",
      detail: `Zielbranch-Drift: erwartet ${candidate.baseSha}, beobachtet ${observedTargetSha}`,
      candidateSha,
    });
  }

  if (input.provenanceValidation) {
    const pv = input.provenanceValidation;
    if (!pv.ok || !pv.provenancePresent) {
      return verdict({
        ok: false,
        code: provenanceValidationToReleaseCode(pv.code),
        detail: pv.detail,
        candidateSha,
      });
    }
  } else if (project.provenanceProfile === "required" && input.provenancePresent === false) {
    return verdict({
      ok: false,
      code: "provenance_required_missing",
      detail: "provenanceProfile=required, Capture/Manifest fehlt",
      candidateSha,
    });
  }

  const syncStatus = input.syncStatus ?? input.provenanceValidation?.syncStatus;
  if (syncStatus === "quarantined") {
    return verdict({
      ok: false,
      code: "provenance_quarantined",
      detail: "Sync quarantined — Promotion verweigert",
      candidateSha,
    });
  }
  if (project.syncPolicy === "private-required" && syncStatus !== undefined && syncStatus !== "verified-remote") {
    return verdict({
      ok: false,
      code: "sync_policy_violation",
      detail: `syncPolicy=private-required, syncStatus=${syncStatus}`,
      candidateSha,
    });
  }

  const satisfied: string[] = [];
  const blocked: string[] = [];
  let failCode: ReleaseGateCode | null = null;
  let failDetail = "";

  for (const id of mandatoryIds(project)) {
    const ev = pickEvidence(evidence, id, candidateSha);
    if (!ev) {
      blocked.push(id);
      failCode ??= "evidence_missing";
      failDetail ||= `Pflichtkriterium ${id} ohne Evidence auf ${candidateSha}`;
      continue;
    }
    if (ev.baseSha !== candidate.baseSha) {
      blocked.push(id);
      failCode ??= "evidence_sha_mismatch";
      failDetail ||= `Evidence ${ev.id} baseSha ${ev.baseSha} ≠ Kandidat-Base ${candidate.baseSha}`;
      continue;
    }
    if (!isTrustedRunner(ev.runnerId, input.trustedRunnerIds)) {
      // T96.15: Vertrauen wird am Gate geprüft, nicht nur dort, wo Evidence entsteht.
      blocked.push(id);
      failCode ??= "evidence_unknown";
      failDetail ||= `Evidence ${ev.id} für ${id}: Runner ${ev.runnerId} nicht vertrauenswürdig`;
      continue;
    }
    if (ev.result !== "pass") {
      blocked.push(id);
      const code = ev.result === "fail" ? "combined_fail" : codeForResult(ev.result);
      failCode ??= code;
      failDetail ||= `Evidence ${ev.id} für ${id}: ${ev.result}`;
      continue;
    }
    satisfied.push(id);
  }

  if (failCode) {
    return verdict({
      ok: false,
      code: failCode,
      detail: failDetail,
      satisfied,
      blocked,
      candidateSha,
    });
  }

  return verdict({
    ok: true,
    code: "ok",
    detail: "Release-Gate bestanden",
    satisfied,
    blocked: [],
    candidateSha,
  });
}
