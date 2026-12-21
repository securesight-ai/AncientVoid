import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { WorktreeManager } from "../../../src/features/workspace/infrastructure/worktree.ts";
import { pruneScratch, scanScratch } from "../../../src/features/workspace/infrastructure/scratch-hygiene.ts";
import { defaultWorkspaceIo } from "../../../src/features/workspace/index.ts";

const git = promisify(execFile);
const DAY = 86_400_000;

describe("Scratch-Hygiene (/var/tmp/av-*)", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  /** Alle Dateien im Baum (außer `.git`-Innenleben) auf „vor n Tagen“ setzen, wie bei einem alten Ordner. */
  const age = async (path: string, days: number) => {
    const t = new Date(Date.now() - days * DAY);
    const { stdout } = await git("find", [path, "-not", "-path", "*/.git/*"]);
    for (const p of stdout.split("\n").filter(Boolean)) await utimes(p, t, t);
  };

  async function setup() {
    const repo = await mkdtemp(join(tmpdir(), "av-scratch-repo-"));
    const root = await mkdtemp(join(tmpdir(), "av-scratch-root-"));
    dirs.push(repo, root);
    const run = (cwd: string, ...args: string[]) => git("git", ["-C", cwd, ...args]);
    await run(repo, "init", "-q", "-b", "main");
    await run(repo, "config", "user.email", "t@ancientvoid.local");
    await run(repo, "config", "user.name", "ancientvoid test");
    await writeFile(join(repo, "a.txt"), "hi\n");
    await run(repo, "add", "a.txt");
    await run(repo, "commit", "-q", "-m", "initial");
    // Ein „origin“ gibt es nur als Ref im selben Repo: refs/remotes/origin/main zeigt auf main.
    await run(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
    const addTree = async (name: string, branch: string) => {
      await run(repo, "worktree", "add", "-q", "-b", branch, join(root, name));
      return join(root, name);
    };
    const worktrees = new WorktreeManager(root, defaultWorkspaceIo());
    return { repo, root, run, addTree, worktrees, opts: (inUse: (path: string) => Promise<boolean> = async () => false) => ({ minAgeMs: 3 * DAY, inUse }) };
  }

  it("entfernt nur alte, saubere, unbenutzte Einträge und behält Arbeit, junge und fremde", async () => {
    const { repo, root, run, addTree, worktrees, opts } = await setup();
    const clean = await addTree("av-clean", "wt-clean");
    const dirty = await addTree("av-dirty", "wt-dirty");
    await writeFile(join(dirty, "neu.txt"), "arbeit\n");
    const ahead = await addTree("av-ahead", "wt-ahead");
    await writeFile(join(ahead, "b.txt"), "b\n");
    await run(ahead, "add", "b.txt");
    await run(ahead, "commit", "-q", "-m", "eigener Commit");
    await addTree("av-young", "wt-young");
    const busy = await addTree("av-busy", "wt-busy");
    for (const p of [clean, dirty, ahead, busy]) await age(p, 10);

    await mkdir(join(root, "av-shots"));
    await writeFile(join(root, "av-shots", "a.png"), "x");
    await age(join(root, "av-shots", "a.png"), 10);
    await age(join(root, "av-shots"), 10);
    await mkdir(join(root, "av-holds-repo", "inner"), { recursive: true });
    await run(join(root, "av-holds-repo", "inner"), "init", "-q");
    await age(join(root, "av-holds-repo", "inner"), 10);
    await age(join(root, "av-holds-repo"), 10);
    await writeFile(join(root, "av-old.log"), "log\n");
    await age(join(root, "av-old.log"), 10);
    await writeFile(join(root, "av-new.log"), "log\n");
    await writeFile(join(root, "fremd.txt"), "nicht unser\n");
    await age(join(root, "fremd.txt"), 99);
    await symlink(repo, join(root, "av-link"));

    const inUse = async (p: string) => p === busy;
    const entries = await scanScratch(root, worktrees, opts(inUse));
    const by = Object.fromEntries(entries.map((e) => [e.name, e.reason]));
    expect(by).toEqual({
      "av-clean": "removable",
      "av-dirty": "work",
      "av-ahead": "work",
      "av-young": "young",
      "av-busy": "in-use",
      "av-shots": "removable",
      "av-holds-repo": "nested-git",
      "av-old.log": "removable",
      "av-new.log": "young",
    });

    const dry = await pruneScratch(root, worktrees, entries, opts(inUse), false);
    expect(dry.removed.map((p) => p.slice(root.length + 1)).sort()).toEqual(["av-clean", "av-old.log", "av-shots"]);
    expect(existsSync(clean)).toBe(true);

    const done = await pruneScratch(root, worktrees, entries, opts(inUse), true);
    expect(done.failed).toEqual([]);
    for (const gone of ["av-clean", "av-shots", "av-old.log"]) expect(existsSync(join(root, gone))).toBe(false);
    for (const kept of ["av-dirty", "av-ahead", "av-young", "av-busy", "av-holds-repo", "av-new.log", "av-link", "fremd.txt"]) expect(existsSync(join(root, kept))).toBe(true);
    expect(existsSync(join(repo, "a.txt"))).toBe(true); // der Link auf das Repo wurde nie verfolgt
    expect((await run(repo, "worktree", "list")).stdout).not.toContain("av-clean");
  });

  it("prüft vor dem Löschen erneut: was nach dem Scan Arbeit bekommt, bleibt", async () => {
    const { root, addTree, worktrees, opts } = await setup();
    const tree = await addTree("av-late", "wt-late");
    await age(tree, 10);
    const entries = await scanScratch(root, worktrees, opts());
    expect(entries[0]?.prunable).toBe(true);
    await writeFile(join(tree, "spaet.txt"), "jetzt Arbeit\n");
    const result = await pruneScratch(root, worktrees, entries, opts(), true);
    expect(result.removed).toEqual([]);
    expect(existsSync(join(tree, "spaet.txt"))).toBe(true);
  });
});
