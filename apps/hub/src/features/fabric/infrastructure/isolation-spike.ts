/**
 * EPIC-P96 T96.6: Timeboxed Spike — Isolation, Base-Orakel, Merge-Strategie,
 * Entire-Harness-Matrix. Keine echten Remote-Merges (AC-P96-5/6/8).
 * P112 T112.55: aufgeteilt (N11 ≤400).
 */

export {
  assertBuilderWorkspaceIsolation,
  chooseIsolationMode,
  evaluateBaseOracle,
} from "./isolation-oracle.ts";
export {
  SPIKE_ENTIRE_0135_HARNESS_ROWS,
  assessMergeLineage,
  buildHarnessMatrixReport,
  recommendMergeStrategy,
  spikeFindings,
} from "./isolation-merge-matrix.ts";
export { measureLocalMergeParents, probeGitIsolation } from "./isolation-probe.ts";
