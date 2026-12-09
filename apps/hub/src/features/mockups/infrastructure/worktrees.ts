import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { MockupSetSummary } from "@ancientvoid/contracts";
import { listMockups } from "./store.ts";

const execFileAsync = promisify(execFile);
const MAX_WORKTREES = 200;

/** `git worktree list --porcelain` → Pfad und Branch je Block; der erste Block ist der Haupt-Checkout. */
export function parseWorktreeList(stdout: string): { path: string; branch: string | null }[] {
  const out: { path: string; branch: string | null }[] = [];
  for (const block of stdout.split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const path = lines.find((l) => l.startsWith("worktree "))?.slice("worktree ".length).trim();
    if (!path) continue;
    const ref = lines.find((l) => l.startsWith("branch "))?.slice("branch ".length).trim();
    out.push({ path, branch: ref ? ref.replace(/^refs\/heads\//, "") : null });
  }
  return out;
}

/** Inhaltlicher Fingerabdruck eines Satzes ohne Dateizeit — gleiche Kopie in einem Worktree zählt nicht als Änderung. */
const signature = (m: MockupSetSummary): string =>
  JSON.stringify([m.title, m.status, m.screens, m.variants, m.fidelities, m.decided, m.floorFindings, m.problems]);

export interface ProjectMockupWorktree {
  path: string;
  branch: string | null;
  main: boolean;
  sets: number;
  /** Sätze, die es im Haupt-Checkout nicht oder anders gibt (beim Haupt-Checkout 0). */
  changed: number;
}

/**
 * Stände eines Projekts mit Entwürfen (EPIC-P99): der Haupt-Checkout immer, weitere Worktrees nur, wenn
 * dort Entwürfe neu oder anders sind als im Haupt-Checkout — so sind sie vor dem Merge sichtbar, ohne
 * dass jede Arbeitskopie mit denselben alten Dateien die Auswahl füllt. Kein Git-Repo ⇒ nur der Ordner.
 */
export async function listMockupWorktrees(project: string): Promise<ProjectMockupWorktree[]> {
  const root = resolve(project);
  const read = (path: string): Promise<MockupSetSummary[]> => listMockups(path).catch(() => []);
  let entries: { path: string; branch: string | null }[];
  try {
    const { stdout } = await execFileAsync("git", ["-C", root, "worktree", "list", "--porcelain"]);
    entries = parseWorktreeList(stdout).slice(0, MAX_WORKTREES);
  } catch {
    entries = [];
  }
  if (entries.length === 0) return [{ path: root, branch: null, main: true, sets: (await read(root)).length, changed: 0 }];
  const mainSets = existsSync(entries[0]!.path) ? await read(entries[0]!.path) : [];
  const known = new Map(mainSets.map((m) => [m.id, signature(m)]));
  const out: ProjectMockupWorktree[] = [{ ...entries[0]!, main: true, sets: mainSets.length, changed: 0 }];
  for (const e of entries.slice(1)) {
    if (!existsSync(e.path)) continue;
    const sets = await read(e.path);
    const changed = sets.filter((m) => known.get(m.id) !== signature(m)).length;
    if (changed > 0) out.push({ ...e, main: false, sets: sets.length, changed });
  }
  return out;
}
