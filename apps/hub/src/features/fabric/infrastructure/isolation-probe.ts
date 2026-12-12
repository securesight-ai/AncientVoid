/**
 * EPIC-P96 T96.6 / P112 T112.55: Git-Isolation-/Merge-Messungen (lokal, kein Remote).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
