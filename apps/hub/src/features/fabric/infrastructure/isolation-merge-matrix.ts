/**
 * EPIC-P96 T96.6 / P112 T112.55: Merge-Lineage, Harness-Matrix, Spike-Findings.
 */
import {
  FABRIC_SCHEMA_VERSION,
  FabricSpikeFinding,
  HarnessMatrixCell,
  HarnessMatrixReport,
  MergeLineageAssessment,
  type EntireCapability,
  type FabricIsolationMode,
  type FabricMergeStrategy,
  type HarnessMatrixCell as HarnessMatrixCellT,
  type HarnessMatrixReport as HarnessMatrixReportT,
} from "@ancientvoid/contracts";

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

