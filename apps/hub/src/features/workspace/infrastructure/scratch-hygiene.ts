import { lstat, readdir, realpath, rm } from "node:fs/promises";
import { join, sep } from "node:path";
import type { PruneResult, ScratchEntry, ScratchReason } from "../domain/worktree-types.ts";
import { scanNamed, type NamedScan } from "./worktree-hygiene.ts";
import type { WorktreeManager } from "./worktree.ts";

/** Agenten legen Arbeitsordner unter /var/tmp/av-* an; niemand räumt sie sonst ab. */
export const SCRATCH_PREFIX = "av-";
export const SCRATCH_MIN_AGE_MS = 3 * 24 * 3600 * 1000;
const WALK_BUDGET = 50_000;

interface Probe {
  newest: number;
  nestedGit: boolean;
  exhausted: boolean;
}

/**
 * Neueste Änderungszeit im Baum und ob darin ein weiteres Git-Repo steckt. Folgt keinen Symlinks.
 * `maxDepth` begrenzt die Tiefe (Git-Worktrees: nur oberste Ebene, den Rest beweist `git status`).
 * `.git` und `node_modules` zählen nur mit ihrem eigenen Eintrag. Ein erschöpftes Budget gilt als
 * „jung“: im Zweifel bleibt der Ordner.
 */
async function probe(path: string, maxDepth: number, depth = 0, state = { left: WALK_BUDGET }, out: Probe = { newest: 0, nestedGit: false, exhausted: false }): Promise<Probe> {
  if (state.left-- <= 0) return { ...out, exhausted: true };
  const st = await lstat(path);
  out.newest = Math.max(out.newest, st.mtimeMs);
  if (!st.isDirectory() || depth >= maxDepth) return out;
  for (const entry of await readdir(path, { withFileTypes: true }).catch(() => [])) {
    if (entry.name === ".git" && depth > 0) out.nestedGit = true;
    if (entry.name === ".git" || entry.name === "node_modules") {
      out.newest = Math.max(out.newest, (await lstat(join(path, entry.name))).mtimeMs);
      continue;
    }
    await probe(join(path, entry.name), maxDepth, depth + 1, state, out);
    if (state.left <= 0) return { ...out, exhausted: true };
  }
  return out;
}

function reasonOf(args: { young: boolean; inUse: boolean; state: ScratchEntry["state"]; foreign: boolean; nestedGit: boolean }): ScratchReason {
  if (args.inUse) return "in-use";
  if (args.foreign) return "foreign";
  if (args.nestedGit) return "nested-git";
  if (args.state === "work") return "work";
  if (args.state === "unknown") return "unknown";
  return args.young ? "young" : "removable";
}

export interface ScratchOptions {
  now?: number;
  minAgeMs?: number;
  inUse: (path: string) => Promise<boolean>;
}

/**
 * Liest `<root>/av-*` (nur direkte Kinder, Symlinks nie; mit `only` nur diesen einen Namen). Entfernbar ist nur, was älter als `minAgeMs`,
 * ohne laufenden Prozess und ohne eigene Arbeit ist: ein Git-Worktree muss sauber und in origin/main
 * aufgegangen sein (gleiche Regel wie bei Session-Worktrees), ein normaler Ordner oder eine Datei
 * darf kein eigenes Git-Repo enthalten.
 */
export async function scanScratch(root: string, worktrees: WorktreeManager, opts: ScratchOptions, only?: string): Promise<ScratchEntry[]> {
  const now = opts.now ?? Date.now();
  const minAge = opts.minAgeMs ?? SCRATCH_MIN_AGE_MS;
  const entries: ScratchEntry[] = [];
  for (const dirent of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!dirent.name.startsWith(SCRATCH_PREFIX) || dirent.isSymbolicLink() || (only !== undefined && dirent.name !== only)) continue;
    const path = join(root, dirent.name);
    const isDir = dirent.isDirectory();
    const hasGit = isDir && (await lstat(join(path, ".git")).then(() => true, () => false));
    const found = await probe(path, hasGit ? 1 : Number.POSITIVE_INFINITY).catch(() => null);
    if (found === null) continue;
    const named = hasGit ? await scanNamed(path, worktrees).catch((): NamedScan => ({ state: "unknown", branch: null, foreign: null })) : null;
    const inUse = isDir ? await opts.inUse(path) : false;
    const ageMs = now - found.newest;
    const young = found.exhausted || ageMs < minAge;
    const state = named?.state ?? "clean";
    const foreign = named !== null && named.foreign !== null;
    const reason = reasonOf({ young, inUse, state, foreign, nestedGit: found.nestedGit });
    entries.push({
      name: dirent.name,
      path,
      kind: hasGit ? "worktree" : isDir ? "dir" : "file",
      sizeBytes: await worktrees.diskUsageBytes(path).catch(() => 0),
      ageMs,
      state,
      branch: named?.branch ?? null,
      inUse,
      reason,
      prunable: reason === "removable",
    });
  }
  return entries;
}

/** Trockenlauf ohne `apply`. Vor jedem Löschen wird neu geprüft: der Scan kann alt sein. */
export async function pruneScratch(root: string, worktrees: WorktreeManager, entries: readonly ScratchEntry[], opts: ScratchOptions, apply: boolean): Promise<PruneResult> {
  const result: PruneResult = { removed: [], branchKept: [], failed: [] };
  const base = await realpath(root);
  for (const entry of entries) {
    if (!entry.prunable) continue;
    if (!apply) {
      result.removed.push(entry.path);
      continue;
    }
    try {
      const again = (await scanScratch(root, worktrees, opts, entry.name)).find((e) => e.path === entry.path);
      if (!again?.prunable) continue;
      const resolved = await realpath(entry.path);
      if (!resolved.startsWith(base + sep) || !entry.name.startsWith(SCRATCH_PREFIX)) throw new Error(`refuse to remove path outside scratch root: ${entry.path}`);
      if (again.kind === "worktree") {
        if (!(await worktrees.removeNamed(entry.path, again.branch))) result.branchKept.push(entry.path);
      } else {
        await rm(entry.path, { recursive: true, force: true });
      }
      result.removed.push(entry.path);
    } catch (err) {
      result.failed.push({ path: entry.path, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return result;
}
