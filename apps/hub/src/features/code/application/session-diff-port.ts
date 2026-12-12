/**
 * EPIC-P112 T112.11 — Port für den Session-Diff in der Code-Fläche.
 * Composition bindet `gitSessionDiff` aus sessions (features-isoliert).
 */

interface DiffFileTouch {
  path: string;
  additions: number;
  deletions: number;
}

interface SessionDiffSnapshot {
  files: DiffFileTouch[];
  commits?: { files: DiffFileTouch[] }[];
}

export interface SessionDiff {
  diff(projectPath: string, worktreeBaseSha?: string | null): Promise<SessionDiffSnapshot>;
}
