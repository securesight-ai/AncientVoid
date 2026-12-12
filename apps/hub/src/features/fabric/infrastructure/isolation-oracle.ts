/**
 * EPIC-P96 T96.6 / P112 T112.55: Isolation-Modus und Base-Orakel.
 */
import {
  BaseOracleVerdict,
  FABRIC_SCHEMA_VERSION,
  FabricIsolationDecision,
  type BaseOracleFailureClass,
  type BaseOracleKind,
} from "@ancientvoid/contracts";

export interface ChooseIsolationInput {
  /** Builder kann gemeinsame Git-Admin-Daten (.git, Hooks, Config, Credentials) lesen/schreiben. */
  sharedGitAdminAccess: boolean;
  /** OS-/Container-Sandbox mit getrennten Credentials behauptet und geprüft. */
  sandboxClaimed: boolean;
  /** Builder kann sibling Workspaces/Refs erreichen. */
  builderCanReachSiblingWorkspaces: boolean;
}

/**
 * Worktree nur, wenn keine gemeinsame Git-Admin-Sicht und Sandbox greift.
 * Sonst disposable_clone (Konzept §11.2 — sicherer Fallback).
 */
export function chooseIsolationMode(input: ChooseIsolationInput) {
  if (input.sharedGitAdminAccess) {
    return FabricIsolationDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      mode: "disposable_clone",
      reason: "shared_git_admin",
      sharedGitAdminAccess: true,
      sandboxClaimed: input.sandboxClaimed,
      builderCanReachSiblingWorkspaces: input.builderCanReachSiblingWorkspaces,
      detail: "Worktree teilt Git-Admin — kein Sicherheitsrand; disposable Clone",
    });
  }
  if (input.builderCanReachSiblingWorkspaces) {
    return FabricIsolationDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      mode: "disposable_clone",
      reason: "builder_can_reach_siblings",
      sharedGitAdminAccess: false,
      sandboxClaimed: input.sandboxClaimed,
      builderCanReachSiblingWorkspaces: true,
      detail: "Builder erreicht Sibling-Workspaces — disposable Clone",
    });
  }
  if (!input.sandboxClaimed) {
    return FabricIsolationDecision.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      mode: "disposable_clone",
      reason: "no_sandbox_claim",
      sharedGitAdminAccess: false,
      sandboxClaimed: false,
      builderCanReachSiblingWorkspaces: false,
      detail: "Keine geprüfte Sandbox — sicherer Fallback disposable Clone",
    });
  }
  return FabricIsolationDecision.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    mode: "worktree",
    reason: "sandbox_and_no_shared_admin",
    sharedGitAdminAccess: false,
    sandboxClaimed: true,
    builderCanReachSiblingWorkspaces: false,
    detail: "Sandbox + kein gemeinsamer Git-Admin → Worktree zulässig",
  });
}

export { assertBuilderWorkspaceIsolation } from "../domain/builder-isolation.ts";

export interface EvaluateBaseOracleInput {
  kind: BaseOracleKind;
  baseSha: string;
  candidateSha: string;
  /** Ergebnis am Base (Bugfix: muss functional fail sein). */
  baseResult: "pass" | "fail" | "unknown" | "stale" | null;
  baseFailureClass: BaseOracleFailureClass | null;
  candidateResult: "pass" | "fail" | "unknown" | "stale" | null;
  /** Vorab erlaubte Alternative, wenn Baseline unmöglich. */
  authorizedAlternative?: boolean;
  evidenceBaseSha?: string | null;
  evidenceCandidateSha?: string | null;
}

/** Base-Orakel: Setup-Rot zählt nicht; fehlende autorisierte Alternative blockiert. */
export function evaluateBaseOracle(input: EvaluateBaseOracleInput) {
  const base = input.evidenceBaseSha ?? input.baseSha;
  const cand = input.evidenceCandidateSha ?? input.candidateSha;
  if (base !== input.baseSha || cand !== input.candidateSha) {
    return BaseOracleVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "sha_mismatch",
      kind: input.kind,
      baseSha: input.baseSha,
      candidateSha: input.candidateSha,
      detail: "Evidence-SHAs weichen von Base/Kandidat ab",
    });
  }

  if (input.kind === "skipped_authorized") {
    if (!input.authorizedAlternative) {
      return BaseOracleVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "missing_authorized_alternative",
        kind: input.kind,
        baseSha: input.baseSha,
        candidateSha: input.candidateSha,
        detail: "Baseline übersprungen ohne autorisierte Alternative",
      });
    }
    if (input.candidateResult !== "pass") {
      return BaseOracleVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "candidate_not_green",
        kind: input.kind,
        baseSha: input.baseSha,
        candidateSha: input.candidateSha,
        detail: "Autorisierte Alternative braucht grünen Kandidaten",
      });
    }
    return BaseOracleVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: true,
      code: "ok",
      kind: input.kind,
      baseSha: input.baseSha,
      candidateSha: input.candidateSha,
      detail: "Autorisierte Alternative ohne Base-Baseline",
    });
  }

  if (input.baseResult == null || input.candidateResult == null) {
    return BaseOracleVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "incomplete_evidence",
      kind: input.kind,
      baseSha: input.baseSha,
      candidateSha: input.candidateSha,
      detail: "Base- oder Kandidaten-Evidence fehlt",
    });
  }

  if (input.kind === "bugfix_baseline") {
    if (input.baseResult === "fail" && input.baseFailureClass === "setup") {
      return BaseOracleVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "setup_failure_not_valid_red",
        kind: input.kind,
        baseSha: input.baseSha,
        candidateSha: input.candidateSha,
        detail: "Setup-Fehler am Base ist kein valides Rot",
      });
    }
    if (input.baseResult !== "fail" || input.baseFailureClass !== "functional") {
      return BaseOracleVerdict.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        ok: false,
        code: "base_not_red",
        kind: input.kind,
        baseSha: input.baseSha,
        candidateSha: input.candidateSha,
        detail: "Bugfix verlangt funktionales Rot am Base-SHA",
      });
    }
  }

  if (input.candidateResult !== "pass") {
    return BaseOracleVerdict.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: false,
      code: "candidate_not_green",
      kind: input.kind,
      baseSha: input.baseSha,
      candidateSha: input.candidateSha,
      detail: `Kandidat ${input.candidateResult}, erwartet pass`,
    });
  }

  return BaseOracleVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    ok: true,
    code: "ok",
    kind: input.kind,
    baseSha: input.baseSha,
    candidateSha: input.candidateSha,
    detail:
      input.kind === "bugfix_baseline"
        ? "Base funktional rot, Kandidat grün"
        : "Feature-Smoke: Kandidat grün",
  });
}

