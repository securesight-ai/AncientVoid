/**
 * Wo die Release-Notes gelesen werden: der Worktree einer Session oder ein Projekt
 * innerhalb der konfigurierten projectRoots. Gebunden in composition/release-notes.ts.
 */
export interface ReleaseNotesTargets {
  /** Worktree der Session; undefined, wenn es die Session nicht gibt. */
  workdirOfSession(sessionId: string): string | undefined;
  /** Liegt der Pfad innerhalb der projectRoots? */
  isProjectAllowed(projectPath: string): Promise<boolean>;
}
