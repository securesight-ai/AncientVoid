import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { WorktreeEntry, WorktreeForeign, WorktreeSessionRow, WorktreeState, PruneResult } from "../domain/worktree-types.ts";
import { mainBranchName } from "../application/main-sync-git.ts";
import { BranchDeleteError, type WorktreeManager } from "./worktree.ts";

const execFileAsync = promisify(execFile);
const RUNNING = new Set(["starting", "working", "waiting_approval", "stopping"]);
const ENDED = new Set(["stopped", "error"]);

/** Only a clean, unused worktree of an archived or ended session may go. */
function prunable(row: WorktreeSessionRow, state: WorktreeState, inUse: boolean): boolean {
  if (state !== "clean" || inUse || RUNNING.has(row.status)) return false;
  return row.archived || ENDED.has(row.status);
}

/** Was `hubctl worktrees` über einen Ordner unter der Basis ohne Session-Zeile weiß (BUG-0386). */
export interface NamedScan {
  state: WorktreeState;
  branch: string | null;
  foreign: WorktreeForeign | null;
}

const git = (cwd: string, args: string[]) => execFileAsync("git", ["-C", cwd, ...args]).then((r) => r.stdout.trim());

/**
 * Sauber heißt: keine uncommitteten oder untracked Dateien und gegenüber
 * `origin/<Hauptbranch>` kein eigener Commit und kein eigener Patch
 * (`git cherry` erkennt aufgenommene Patches auch nach Rebase). Lässt sich
 * das nicht prüfen (kein Git, kein Remote-Ref), bleibt der Ordner: `unknown`.
 */
export async function scanNamed(path: string, worktrees: WorktreeManager): Promise<NamedScan> {
  const gitDir = await git(path, ["rev-parse", "--path-format=absolute", "--git-dir"]).catch(() => null);
  if (gitDir === null) return { state: "unknown", branch: null, foreign: "no-git" };
  const commonDir = await git(path, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const foreign: WorktreeForeign | null = await realpath(gitDir) === await realpath(commonDir)
    ? "main-checkout"
    : existsSync(join(gitDir, "locked"))
      ? "locked"
      : null;
  const branch = await git(path, ["symbolic-ref", "--short", "HEAD"]).catch(() => null);
  try {
    const head = await git(path, ["rev-parse", "HEAD"]);
    const status = await git(path, ["status", "--porcelain"]);
    if (status !== "") return { state: "work", branch, foreign };
    if (await worktrees.isInOriginMain(head, path)) return { state: "clean", branch, foreign };
    const originHead = await git(path, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).catch(() => "");
    const cherry = await git(path, ["cherry", `refs/remotes/origin/${mainBranchName({ defaultBranch: "" }, originHead)}`, "HEAD"]);
    return { state: cherry.split("\n").some((line) => line.startsWith("+")) ? "work" : "clean", branch, foreign };
  } catch {
    // Kein HEAD, kein Remote-Ref oder unlesbare Metadaten: nichts beweisbar — bleibt.
    return { state: "unknown", branch, foreign };
  }
}

export async function scanWorktrees(
  worktrees: WorktreeManager,
  sessions: readonly WorktreeSessionRow[],
  inUse: (path: string, session: WorktreeSessionRow) => Promise<boolean>,
): Promise<WorktreeEntry[]> {
  const entries: WorktreeEntry[] = [];
  for (const row of sessions) {
    const path = worktrees.pathFor(row.id);
    if (!existsSync(path)) continue;
    let state: WorktreeState;
    try {
      state = (await worktrees.hasWork(row.id, row.worktreeSha, row.project)) ? "work" : "clean";
    } catch {
      state = "unknown";
    }
    const used = await inUse(path, row);
    const sizeBytes = await worktrees.diskUsageBytes(path).catch(() => 0);
    entries.push({
      sessionId: row.id,
      name: "",
      kind: "session",
      project: row.project,
      path,
      sizeBytes,
      status: row.status,
      archived: row.archived,
      state,
      branch: await worktrees.branchFor(row.id),
      inUse: used,
      foreign: null,
      prunable: prunable(row, state, used),
    });
  }
  const withSession = new Set(sessions.map((row) => row.id));
  for (const name of await worktrees.listBaseDirs()) {
    if (withSession.has(name)) continue;
    const path = worktrees.pathFor(name);
    const scanned = await scanNamed(path, worktrees);
    const row: WorktreeSessionRow = { id: name, project: "", status: "", archived: false, worktreeSha: null };
    const used = await inUse(path, row);
    const sizeBytes = await worktrees.diskUsageBytes(path).catch(() => 0);
    entries.push({
      sessionId: name,
      name,
      kind: "named",
      project: "",
      path,
      sizeBytes,
      status: "",
      archived: false,
      state: scanned.state,
      branch: scanned.branch,
      inUse: used,
      foreign: scanned.foreign,
      prunable: scanned.foreign === null && scanned.state === "clean" && !used,
    });
  }
  return entries;
}

/** Dry run unless `apply`. Re-checks right before each removal: the scan may
 * be old and an agent may have written since. Benannte Worktrees gehen nur
 * über `git worktree remove` in ihrem Repo, nie über einen Ordner-Löschvorgang. */
export async function pruneWorktrees(
  worktrees: WorktreeManager,
  sessions: readonly WorktreeSessionRow[],
  entries: readonly WorktreeEntry[],
  inUse: (path: string, session: WorktreeSessionRow) => Promise<boolean>,
  apply: boolean,
): Promise<PruneResult> {
  const result: PruneResult = { removed: [], branchKept: [], failed: [] };
  const byId = new Map(sessions.map((row) => [row.id, row]));
  for (const entry of entries) {
    if (!entry.prunable) continue;
    if (!apply) {
      result.removed.push(entry.path);
      continue;
    }
    if (entry.kind === "named") {
      const row: WorktreeSessionRow = { id: entry.sessionId, project: "", status: "", archived: false, worktreeSha: null };
      try {
        const again = await scanNamed(entry.path, worktrees);
        if (again.foreign !== null || again.state !== "clean" || (await inUse(entry.path, row))) continue;
        if (!(await worktrees.removeNamed(entry.path, again.branch))) result.branchKept.push(entry.path);
      } catch (err) {
        result.failed.push({ path: entry.path, error: err instanceof Error ? err.message : String(err) });
        // Der Worktree ist weg, nur das Löschen des Zweigs scheiterte (BUG-0413): bleibt als entfernt, mit Fehlerzeile.
        if (err instanceof BranchDeleteError) result.removed.push(entry.path);
        continue;
      }
      result.removed.push(entry.path);
      continue;
    }
    const row = byId.get(entry.sessionId);
    if (!row) continue;
    try {
      if ((await worktrees.hasWork(row.id, row.worktreeSha, row.project)) || (await inUse(entry.path, row))) continue;
      await worktrees.remove(row.id, row.project);
      result.removed.push(entry.path);
    } catch (err) {
      result.failed.push({ path: entry.path, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return result;
}
