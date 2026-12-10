/** EPIC-P14: what `hubctl worktrees` knows about a session's worktree. */
export interface WorktreeSessionRow {
  id: string;
  project: string;
  status: string;
  archived: boolean;
  worktreeSha: string | null;
}

/** `work`: uncommitted files or commits the project lacks (BUG-0027).
 * `unknown`: the check itself failed — treated like work, never removed. */
export type WorktreeState = "clean" | "work" | "unknown";

export interface WorktreeEntry {
  sessionId: string;
  project: string;
  path: string;
  sizeBytes: number;
  status: string;
  archived: boolean;
  state: WorktreeState;
  /** A process has its cwd inside the worktree (e.g. a persistent ACP worker). */
  inUse: boolean;
  prunable: boolean;
}

export interface PruneResult {
  removed: string[];
  failed: { path: string; error: string }[];
}
