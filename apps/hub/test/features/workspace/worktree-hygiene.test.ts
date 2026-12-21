import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { WorktreeManager } from "../../../src/features/workspace/infrastructure/worktree.ts";
import { pruneWorktrees, scanWorktrees } from "../../../src/features/workspace/infrastructure/worktree-hygiene.ts";
import type { WorktreeSessionRow } from "../../../src/features/workspace/domain/worktree-types.ts";
import { createNodeWorkspaceIo } from "../../../src/features/workspace/index.ts";

const io = createNodeWorkspaceIo(process.env);

const git = promisify(execFile);

describe("EPIC-P14 worktree hygiene", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function setup() {
    const repo = await mkdtemp(join(tmpdir(), "ancientvoid-wh-repo-"));
    const out = await mkdtemp(join(tmpdir(), "ancientvoid-wh-out-"));
    dirs.push(repo, out);
    await git("git", ["-C", repo, "init", "-q", "-b", "main"]);
    await git("git", ["-C", repo, "config", "user.email", "t@ancientvoid.local"]);
    await git("git", ["-C", repo, "config", "user.name", "ancientvoid test"]);
    await writeFile(join(repo, "a.txt"), "hi\n");
    await git("git", ["-C", repo, "add", "a.txt"]);
    await git("git", ["-C", repo, "commit", "-q", "-m", "initial"]);
    const worktrees = new WorktreeManager(out, io);
    const row = async (id: string, over: Partial<WorktreeSessionRow>): Promise<WorktreeSessionRow> => {
      const created = await worktrees.create(id, repo);
      return { id, project: repo, status: "idle", archived: true, worktreeSha: created!.baseSha, ...over };
    };
    return { repo, worktrees, row };
  }

  it("classifies clean / work / in use / running and prunes only the safe one", async () => {
    const { worktrees, row } = await setup();
    const clean = await row("clean", {});
    const dirty = await row("dirty", {});
    await writeFile(join(worktrees.pathFor("dirty"), "new.txt"), "arbeit\n");
    const busy = await row("busy", {});
    const running = await row("running", { status: "working" });
    const active = await row("active", { archived: false, status: "idle" });
    const ended = await row("ended", { archived: false, status: "stopped" });
    const sessions = [clean, dirty, busy, running, active, ended];
    const inUse = async (path: string) => path === worktrees.pathFor("busy");

    const entries = await scanWorktrees(worktrees, sessions, inUse);
    const by = Object.fromEntries(entries.map((e) => [e.sessionId, e]));
    expect(by.clean).toMatchObject({ state: "clean", inUse: false, prunable: true });
    expect(by.dirty).toMatchObject({ state: "work", prunable: false });
    expect(by.busy).toMatchObject({ state: "clean", inUse: true, prunable: false });
    expect(by.running).toMatchObject({ prunable: false });
    expect(by.active).toMatchObject({ prunable: false }); // not archived, not ended
    expect(by.ended).toMatchObject({ prunable: true });
    expect(by.clean!.sizeBytes).toBeGreaterThan(0);

    // Dry run: reports, changes nothing on disk.
    const dry = await pruneWorktrees(worktrees, sessions, entries, inUse, false);
    expect(dry.removed.sort()).toEqual([worktrees.pathFor("clean"), worktrees.pathFor("ended")].sort());
    for (const id of ["clean", "dirty", "busy", "running", "active", "ended"]) expect(existsSync(worktrees.pathFor(id))).toBe(true);

    // Apply: only the safe two go, work stays untouched.
    const applied = await pruneWorktrees(worktrees, sessions, entries, inUse, true);
    expect(applied.failed).toEqual([]);
    expect(existsSync(worktrees.pathFor("clean"))).toBe(false);
    expect(existsSync(worktrees.pathFor("ended"))).toBe(false);
    for (const id of ["dirty", "busy", "running", "active"]) expect(existsSync(worktrees.pathFor(id))).toBe(true);
    expect(existsSync(join(worktrees.pathFor("dirty"), "new.txt"))).toBe(true);
  });

  it("re-checks right before removing: work written after the scan is kept", async () => {
    const { worktrees, row } = await setup();
    const late = await row("late", {});
    const sessions = [late];
    const entries = await scanWorktrees(worktrees, sessions, async () => false);
    expect(entries[0]!.prunable).toBe(true);
    await writeFile(join(worktrees.pathFor("late"), "later.txt"), "nachträglich\n"); // agent wrote after the scan
    const result = await pruneWorktrees(worktrees, sessions, entries, async () => false, true);
    expect(result.removed).toEqual([]);
    expect(existsSync(join(worktrees.pathFor("late"), "later.txt"))).toBe(true);
  });

  it("BUG-0382: hinter origin/main gemergte Arbeit wird auch bei altem Projekt-Checkout entfernbar", async () => {
    const { repo, worktrees, row } = await setup();
    const origin = await mkdtemp(join(tmpdir(), "ancientvoid-wh-origin-"));
    dirs.push(origin);
    await git("git", ["-C", origin, "init", "-q", "--bare", "-b", "main"]);
    await git("git", ["-C", repo, "remote", "add", "origin", origin]);
    await git("git", ["-C", repo, "push", "-q", "origin", "main"]);
    const base = await row("synced", {});
    await writeFile(join(worktrees.pathFor("synced"), "merged.txt"), "auf origin\n");
    await git("git", ["-C", worktrees.pathFor("synced"), "add", "merged.txt"]);
    await git("git", ["-C", worktrees.pathFor("synced"), "commit", "-q", "-m", "agent change"]);
    // Der Commit ist über einen anderen Weg in origin/main gelandet; der lokale Checkout bleibt dahinter.
    await git("git", ["-C", worktrees.pathFor("synced"), "push", "-q", "origin", "HEAD:refs/heads/main"]);
    await git("git", ["-C", repo, "fetch", "-q", "origin"]);
    const sessions = [base];
    const entries = await scanWorktrees(worktrees, sessions, async () => false);
    expect(entries[0]).toMatchObject({ state: "clean", prunable: true });
    const result = await pruneWorktrees(worktrees, sessions, entries, async () => false, true);
    expect(result.removed).toEqual([worktrees.pathFor("synced")]);
  });

  it("BUG-0386: Ordner ohne Session-Zeile werden gelistet; prune entfernt nur saubere, gemergte, ungenutzte über git", async () => {
    const { repo, worktrees, row } = await setup();
    const origin = await mkdtemp(join(tmpdir(), "ancientvoid-wh-origin-"));
    dirs.push(origin);
    await git("git", ["-C", origin, "init", "-q", "--bare", "-b", "main"]);
    await git("git", ["-C", repo, "remote", "add", "origin", origin]);
    await git("git", ["-C", repo, "push", "-q", "origin", "main"]);
    const head = (await git("git", ["-C", repo, "rev-parse", "HEAD"])).stdout.trim();
    const session = await row("with-session", { archived: false });
    const named = async (name: string, branch: string) => {
      await git("git", ["-C", repo, "worktree", "add", "-q", "-b", branch, worktrees.pathFor(name), head]);
    };
    await named("merged", "feat/merged");
    await named("dirty", "feat/dirty");
    await writeFile(join(worktrees.pathFor("dirty"), "x.txt"), "arbeit\n");
    const clone = worktrees.pathFor("own-clone");
    await mkdir(clone, { recursive: true });
    await git("git", ["-C", clone, "init", "-q", "-b", "main"]);
    const entries = await scanWorktrees(worktrees, [session], async () => false);
    const by = Object.fromEntries(entries.map((e) => [e.sessionId, e]));
    expect(Object.keys(by).sort()).toEqual(["dirty", "merged", "own-clone", "with-session"]);
    expect(by.merged).toMatchObject({ kind: "named", name: "merged", branch: "feat/merged", state: "clean", foreign: null, prunable: true });
    expect(by.dirty).toMatchObject({ state: "work", prunable: false });
    expect(by["own-clone"]).toMatchObject({ state: "unknown", foreign: "main-checkout", prunable: false });
    expect(by["with-session"]).toMatchObject({ kind: "session", name: "", foreign: null });

    const used = async (path: string) => path === worktrees.pathFor("merged");
    const busy = await scanWorktrees(worktrees, [session], used);
    expect(busy.find((e) => e.name === "merged")).toMatchObject({ inUse: true, prunable: false });

    const result = await pruneWorktrees(worktrees, [session], entries, async () => false, true);
    expect(result.removed).toEqual([worktrees.pathFor("merged")]);
    expect(result.branchKept).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(existsSync(worktrees.pathFor("merged"))).toBe(false);
    expect(existsSync(worktrees.pathFor("dirty"))).toBe(true);
    expect(existsSync(clone)).toBe(true);
    expect(existsSync(worktrees.pathFor("with-session"))).toBe(true); // aktive Session bleibt
    expect((await git("git", ["-C", repo, "branch", "--list", "feat/merged"])).stdout.trim()).toBe("");
  });

  it("BUG-0386: der Branch bleibt, wenn HEAD ihn nicht enthält (nur git branch -d)", async () => {
    const { repo, worktrees, row } = await setup();
    const origin = await mkdtemp(join(tmpdir(), "ancientvoid-wh-origin-"));
    dirs.push(origin);
    await git("git", ["-C", origin, "init", "-q", "--bare", "-b", "main"]);
    await git("git", ["-C", repo, "remote", "add", "origin", origin]);
    await git("git", ["-C", repo, "push", "-q", "origin", "main"]);
    const base = (await git("git", ["-C", repo, "rev-parse", "HEAD"])).stdout.trim();
    await writeFile(join(repo, "b.txt"), "b\n");
    await git("git", ["-C", repo, "add", "b.txt"]);
    await git("git", ["-C", repo, "commit", "-q", "-m", "b"]);
    await git("git", ["-C", repo, "push", "-q", "origin", "main"]);
    const ahead = (await git("git", ["-C", repo, "rev-parse", "HEAD"])).stdout.trim();
    // Projekt-Checkout hinkt hinter origin/main zurück.
    await git("git", ["-C", repo, "reset", "-q", "--hard", base]);
    const session = await row("with-session", { archived: false });
    await git("git", ["-C", repo, "worktree", "add", "-q", "-b", "feat/ahead", worktrees.pathFor("ahead"), ahead]);
    const entries = await scanWorktrees(worktrees, [session], async () => false);
    expect(entries.find((e) => e.name === "ahead")).toMatchObject({ state: "clean", prunable: true });
    const result = await pruneWorktrees(worktrees, [session], entries, async () => false, true);
    expect(result.removed).toEqual([worktrees.pathFor("ahead")]);
    expect(result.branchKept).toEqual([worktrees.pathFor("ahead")]);
    expect(existsSync(worktrees.pathFor("ahead"))).toBe(false);
    expect((await git("git", ["-C", repo, "branch", "--list", "feat/ahead"])).stdout.trim()).toBe("feat/ahead");
  });

  it("BUG-0413: ein anderer Fehler beim Löschen des Zweigs steht mit seiner Meldung unter den Fehlern, nicht als „nicht gemergt“", async () => {
    const { repo, worktrees, row } = await setup();
    const origin = await mkdtemp(join(tmpdir(), "ancientvoid-wh-origin-"));
    dirs.push(origin);
    await git("git", ["-C", origin, "init", "-q", "--bare", "-b", "main"]);
    await git("git", ["-C", repo, "remote", "add", "origin", origin]);
    await git("git", ["-C", repo, "push", "-q", "origin", "main"]);
    const session = await row("with-session", { archived: false });
    await git("git", ["-C", repo, "worktree", "add", "-q", "-b", "feat/locked", worktrees.pathFor("locked")]);
    await mkdir(join(repo, ".git", "refs", "heads", "feat"), { recursive: true });
    await writeFile(join(repo, ".git", "refs", "heads", "feat", "locked.lock"), "");
    const entries = await scanWorktrees(worktrees, [session], async () => false);
    const result = await pruneWorktrees(worktrees, [session], entries, async () => false, true);
    expect(result.branchKept).toEqual([]);
    expect(result.removed).toEqual([worktrees.pathFor("locked")]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]!.error).toMatch(/lock/i);
    expect(existsSync(worktrees.pathFor("locked"))).toBe(false);
  });

  it("skips sessions whose worktree directory does not exist", async () => {
    const { worktrees } = await setup();
    const entries = await scanWorktrees(worktrees, [{ id: "gone", project: "/x", status: "idle", archived: true, worktreeSha: null }], async () => false);
    expect(entries).toEqual([]);
  });
});
