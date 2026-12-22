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

/** `session`: hat eine Session-Zeile. `named`: Ordner unter der Basis ohne Session-Zeile (BUG-0386). */
type WorktreeKind = "session" | "named";

/** Warum ein benannter Ordner kein verknüpfter Git-Worktree ist — die nur gelistet, nie entfernt werden. */
export type WorktreeForeign = "no-git" | "main-checkout" | "locked";

export interface WorktreeEntry {
  sessionId: string;
  /** Bei `named` der Ordnername, sonst leer. */
  name: string;
  kind: WorktreeKind;
  project: string;
  path: string;
  sizeBytes: number;
  status: string;
  archived: boolean;
  state: WorktreeState;
  /** Ausgecheckter Branch, null bei detached HEAD. */
  branch: string | null;
  /** A process has its cwd inside the worktree (e.g. a persistent ACP worker). */
  inUse: boolean;
  foreign: WorktreeForeign | null;
  prunable: boolean;
}

export interface PruneResult {
  removed: string[];
  /** Worktree weg, Branch aber nicht in HEAD gemergt — `git branch -d` hat abgelehnt. */
  branchKept: string[];
  failed: { path: string; error: string }[];
}

/** Warum ein `av-*`-Eintrag im Scratch-Verzeichnis bleibt oder geht. */
export type ScratchReason = "removable" | "young" | "in-use" | "work" | "unknown" | "foreign" | "nested-git";

/** Ein `av-*`-Eintrag direkt unter dem Scratch-Verzeichnis (z. B. /var/tmp), den Agenten dort angelegt haben. */
export interface ScratchEntry {
  name: string;
  path: string;
  kind: "worktree" | "dir" | "file";
  sizeBytes: number;
  ageMs: number;
  state: WorktreeState;
  branch: string | null;
  inUse: boolean;
  reason: ScratchReason;
  prunable: boolean;
}
