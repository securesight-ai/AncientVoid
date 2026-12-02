import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  BaseOracleVerdict,
  BUILDER_FORBIDDEN_RESOURCES,
  BUILDER_FORBIDDEN_WRITE_GLOBS,
  FABRIC_SCHEMA_VERSION,
  FabricIsolationDecision,
  FabricSpikeFinding,
  HarnessMatrixCell,
  HarnessMatrixReport,
  MergeLineageAssessment,
  type BaseOracleFailureClass,
  type BaseOracleKind,
  type EntireCapability,
  type FabricIsolationMode,
  type FabricMergeStrategy,
  type HarnessMatrixCell as HarnessMatrixCellT,
  type HarnessMatrixReport as HarnessMatrixReportT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.6: Timeboxed Spike — Isolation, Base-Orakel, Merge-Strategie,
 * Entire-Harness-Matrix. Keine echten Remote-Merges (AC-P96-5/6/8).
 */

const execFileAsync = promisify(execFile);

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

export interface BuilderIsolationCheckInput {
  writeGlobs: readonly string[];
  resources: readonly string[];
  /** true wenn Prüfkommando Netzwerk/Remote ohne Grant anstoßen könnte. */
  checkCommandHasUnauthorizedEgress: boolean;
  /** true wenn Builder hidden fixtures lesen kann. */
  canReadHiddenFixtures: boolean;
}

export type BuilderIsolationCheckResult =
  | { ok: true }
  | { ok: false; code: "hidden_fixtures" | "forbidden_resource" | "unauthorized_egress"; detail: string };

/** AC-P96-8 / Q18 / Q19: Builder ohne Hidden-Fixtures, Secrets, Merge-Token, Egress. */
export function assertBuilderWorkspaceIsolation(
  input: BuilderIsolationCheckInput,
): BuilderIsolationCheckResult {
  if (input.canReadHiddenFixtures) {
    return { ok: false, code: "hidden_fixtures", detail: "Builder liest hidden fixtures (Q18)" };
  }
  for (const glob of input.writeGlobs) {
    const forbidden = BUILDER_FORBIDDEN_WRITE_GLOBS.some(
      (f) => glob === f || glob.includes("hidden/fixtures"),
    );
    if (forbidden) {
      return {
        ok: false,
        code: "hidden_fixtures",
        detail: `Write-Glob ${glob} trifft hidden fixtures`,
      };
    }
  }
  for (const resource of input.resources) {
    if ((BUILDER_FORBIDDEN_RESOURCES as readonly string[]).includes(resource)) {
      return {
        ok: false,
        code: "forbidden_resource",
        detail: `Builder-Ressource ${resource} verboten (Q18)`,
      };
    }
  }
  if (input.checkCommandHasUnauthorizedEgress) {
    return {
      ok: false,
      code: "unauthorized_egress",
      detail: "Prüfkommando mit unautorisierter Außenwirkung (Q19)",
    };
  }
  return { ok: true };
}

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

export interface AssessMergeLineageInput {
  strategy: FabricMergeStrategy;
  /** Anzahl Eltern des finalen Commits (merge_commit typisch 2). */
  parentCount: number;
  /** true wenn Original-Task-SHAs/Checkpoints explizit gemappt sind. */
  explicitLineageMapping: boolean;
}

/**
 * Merge-Commit hält Eltern nachvollziehbar; Squash/Rebase brauchen Mapping.
 * conflict_recovery ohne Mapping = nicht lineage-safe.
 */
export function assessMergeLineage(input: AssessMergeLineageInput) {
  if (input.strategy === "merge_commit") {
    const preserved = input.parentCount >= 2;
    return MergeLineageAssessment.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      strategy: "merge_commit",
      lineagePreserved: preserved,
      requiresExplicitMapping: false,
      parentCount: input.parentCount,
      detail: preserved
        ? "Merge-Commit bewahrt Eltern-SHAs"
        : "Merge-Commit ohne zwei Eltern — Lineage unsicher",
    });
  }
  if (input.strategy === "squash" || input.strategy === "rebase") {
    return MergeLineageAssessment.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      strategy: input.strategy,
      lineagePreserved: input.explicitLineageMapping,
      requiresExplicitMapping: true,
      parentCount: input.parentCount,
      detail: input.explicitLineageMapping
        ? `${input.strategy}: Lineage nur über explizites Mapping`
        : `${input.strategy}: ohne Mapping gehen Task-SHAs/Checkpoints verloren`,
    });
  }
  return MergeLineageAssessment.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    strategy: "conflict_recovery",
    lineagePreserved: input.explicitLineageMapping,
    requiresExplicitMapping: true,
    parentCount: input.parentCount,
    detail: "Konflikt-Recovery nur mit Mapping + neuer Integration-Aufgabe",
  });
}

/** Default für neue Fabric-Projekte laut Spike: Merge-Commit + CAS-Queue. */
export function recommendMergeStrategy(opts?: {
  hostMergeQueueAvailable?: boolean;
}): FabricMergeStrategy {
  // Host-Queue ändert den Broker-Pfad nicht — immer merge_commit als Lineage-Default.
  void opts?.hostMergeQueueAvailable;
  return "merge_commit";
}

export interface HarnessProbeRow {
  harness: string;
  capability: EntireCapability;
  headlessOk: boolean;
  worktreeOk: boolean;
  captureOk: boolean;
  notes: string;
}

/** Baut den Spike-Bericht; unsupported/unavailable bleiben sichtbar (kein stiller Pass). */
export function buildHarnessMatrixReport(input: {
  id?: string;
  entireVersion: string;
  backend?: string | null;
  pinnedAt: string;
  rows: readonly HarnessProbeRow[];
  detail?: string;
}): HarnessMatrixReportT {
  const rows: HarnessMatrixCellT[] = input.rows.map((row) =>
    HarnessMatrixCell.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      harness: row.harness,
      capability: row.capability,
      headlessOk: row.headlessOk,
      worktreeOk: row.worktreeOk,
      captureOk: row.captureOk,
      notes: row.notes,
    }),
  );
  return HarnessMatrixReport.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: input.id ?? "spike-harness-matrix",
    entireVersion: input.entireVersion,
    backend: input.backend ?? null,
    pinnedAt: input.pinnedAt,
    rows,
    detail: input.detail ?? "T96.6 Entire-Harness-Matrix (Spike)",
  });
}

/** Empirische Matrix-Zeilen für Entire 0.13.5 (Messbericht 02.12.2026). */
export const SPIKE_ENTIRE_0135_HARNESS_ROWS: readonly HarnessProbeRow[] = [
  {
    harness: "opencode",
    capability: "supported",
    headlessOk: true,
    worktreeOk: true,
    captureOk: true,
    notes: "entire status agents=[OpenCode]; Capture via Hooks im Worktree messbar",
  },
  {
    harness: "claude-code",
    capability: "unsupported",
    headlessOk: false,
    worktreeOk: false,
    captureOk: false,
    notes: "nicht im lokalen Entire-Status; Qualifikation ausstehend",
  },
  {
    harness: "codex",
    capability: "unsupported",
    headlessOk: false,
    worktreeOk: false,
    captureOk: false,
    notes: "nicht im lokalen Entire-Status; Qualifikation ausstehend",
  },
  {
    harness: "pi",
    capability: "unsupported",
    headlessOk: false,
    worktreeOk: false,
    captureOk: false,
    notes: "Oh My Pi / Pi unbestätigt — nicht gleichsetzen",
  },
  {
    harness: "cursor",
    capability: "unsupported",
    headlessOk: false,
    worktreeOk: false,
    captureOk: false,
    notes: "IDE-Harness; headless/Capture nicht im Spike belegt",
  },
  {
    harness: "deepseek-harness",
    capability: "unavailable",
    headlessOk: false,
    worktreeOk: false,
    captureOk: false,
    notes: "unconfirmed family — unavailable, kein stiller Pass",
  },
];

export function spikeFindings(params: {
  isolationMode: FabricIsolationMode;
  mergeStrategy: FabricMergeStrategy;
  entireVersion: string;
  supportedHarnesses: readonly string[];
}): ReturnType<typeof FabricSpikeFinding.parse>[] {
  return [
    FabricSpikeFinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      topic: "isolation",
      decision: params.isolationMode,
      evidence:
        "Worktree teilt gitdir; disposable Clone ist Default ohne Sandbox-Nachweis (Fixture-Messung)",
      realMergesPerformed: false,
    }),
    FabricSpikeFinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      topic: "base_oracle",
      decision: "functional_base_red_required_for_bugfix",
      evidence: "Setup-Rot am Base blockiert; autorisierte Alternative nur explizit",
      realMergesPerformed: false,
    }),
    FabricSpikeFinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      topic: "merge_strategy",
      decision: params.mergeStrategy,
      evidence: "Merge-Commit bewahrt Eltern; Squash/Rebase brauchen Mapping; kein Remote-Merge",
      realMergesPerformed: false,
    }),
    FabricSpikeFinding.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      topic: "entire_harness",
      decision: `entire@${params.entireVersion};supported=${params.supportedHarnesses.join(",") || "none"}`,
      evidence: "Matrix aus entire version/status; unsupported sichtbar",
      realMergesPerformed: false,
    }),
  ];
}

export interface GitIsolationProbeResult {
  worktreeSharesGitDir: boolean;
  disposableCloneSeparateGitDir: boolean;
  worktreeGitCommonDir: string;
  mainGitCommonDir: string;
  cloneGitCommonDir: string;
  durationMs: number;
}

/**
 * Misst an einem Fixture-Repo, ob Worktree git-common-dir teilt und Clone getrennt ist.
 * Kein Remote-Push/Merge.
 */
export async function probeGitIsolation(paths: {
  mainCheckout: string;
  worktreePath: string;
  disposableClone: string;
}): Promise<GitIsolationProbeResult> {
  const started = Date.now();
  const { realpath } = await import("node:fs/promises");
  const { resolve, isAbsolute } = await import("node:path");
  const commonDir = async (cwd: string) => {
    const { stdout } = await execFileAsync("git", ["-C", cwd, "rev-parse", "--git-common-dir"]);
    const raw = stdout.trim();
    const abs = isAbsolute(raw) ? raw : resolve(cwd, raw);
    return realpath(abs);
  };

  const mainGitCommonDir = await commonDir(paths.mainCheckout);
  const worktreeGitCommonDir = await commonDir(paths.worktreePath);
  const cloneGitCommonDir = await commonDir(paths.disposableClone);

  return {
    worktreeSharesGitDir: mainGitCommonDir === worktreeGitCommonDir,
    disposableCloneSeparateGitDir: cloneGitCommonDir !== mainGitCommonDir,
    worktreeGitCommonDir,
    mainGitCommonDir,
    cloneGitCommonDir,
    durationMs: Date.now() - started,
  };
}

export async function measureLocalMergeParents(repoPath: string, mergeSha: string): Promise<number> {
  const { stdout } = await execFileAsync("git", ["-C", repoPath, "rev-list", "--parents", "-n", "1", mergeSha]);
  const parts = stdout.trim().split(/\s+/);
  return Math.max(0, parts.length - 1);
}
