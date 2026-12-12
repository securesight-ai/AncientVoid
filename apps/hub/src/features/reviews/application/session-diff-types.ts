/**
 * EPIC-P112 T112.11 — Ergebnisform des Session-Diffs für die Reviews-Fläche.
 * Technik-Kopie aus `features/sessions/domain/session-diff.ts` (ADR-0146,
 * features-isoliert): keine Feature-zu-Feature-Importe.
 */

export interface DiffHunk {
  header: string;
  functionContext: string | null;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  body: string;
  collapsed: boolean;
}

export interface SessionDiffFile {
  path: string;
  additions: number;
  deletions: number;
  binary: boolean;
  hunks: DiffHunk[];
}

interface DiffCommit {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  subject: string;
  files: SessionDiffFile[];
  oversize?: { files: number | null; changedLines: number | null };
}

export interface SessionDiffResult {
  baseline?: {
    dirtyAtStart: string[];
    dirtyTruncated: boolean;
    headAtStart: string | null;
    branchAtStart: string | null;
  };
  files: SessionDiffFile[];
  commits: DiffCommit[];
  commitsTruncated?: boolean;
  patch: string;
  truncated: boolean;
  baseRef: string;
  error?: string;
}

/** Port: composition bindet `gitSessionDiff` aus sessions. */
export interface SessionDiff {
  diff(projectPath: string, worktreeBaseSha?: string | null): Promise<SessionDiffResult>;
}
