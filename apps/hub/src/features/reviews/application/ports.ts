import type { SessionDiffResult } from "../domain/session-diff.ts";

/**
 * EPIC-P112 T112.30: Hafen für Journal-Dateien, UUID und git HEAD —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */

export interface ReviewsIo {
  exists(path: string): boolean;
  readFileUtf8(path: string): string;
  /** `flag: "a"` hängt an (Journalzeile). */
  writeFileUtf8(path: string, data: string, opts?: { flag?: string }): void;
  mkdirRecursive(path: string): void;
  rename(from: string, to: string): void;
  randomUUID(): string;
  /** `git rev-parse HEAD` — null wenn kein Repo/Commit (ehrlich, nicht geraten). */
  gitHeadSha(workdir: string): Promise<string | null>;
}

/** Port: composition bindet `gitSessionDiff` aus sessions. */
export interface SessionDiff {
  diff(projectPath: string, worktreeBaseSha?: string | null): Promise<SessionDiffResult>;
}
