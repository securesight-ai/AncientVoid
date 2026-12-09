import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listMockupWorktrees, parseWorktreeList } from "../../../../../packages/core/src/modules/mockups/worktrees.ts";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { stdio: "pipe" });

describe("Entwürfe je Stand (Haupt-Checkout + Worktrees)", () => {
  it("liest Pfad und Branch aus --porcelain, losgelöster HEAD hat keinen Branch", () => {
    const out = parseWorktreeList("worktree /r/main\nHEAD abc\nbranch refs/heads/main\n\nworktree /r/wt\nHEAD def\ndetached\n");
    expect(out).toEqual([{ path: "/r/main", branch: "main" }, { path: "/r/wt", branch: null }]);
  });

  it("Haupt-Checkout immer, Worktree nur mit neuen/geänderten Entwürfen — ohne Merge sichtbar", async () => {
    const base = await realpath(await mkdtemp(join(tmpdir(), "av-mk-wt-")));
    try {
      const main = join(base, "proj");
      await mkdir(main);
      git(main, "init", "-q", "-b", "main");
      git(main, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init");
      git(main, "worktree", "add", "-q", "-b", "mit-entwurf", join(base, "wt-a"));
      git(main, "worktree", "add", "-q", "-b", "ohne-entwurf", join(base, "wt-b"));
      git(main, "worktree", "add", "-q", "-b", "nur-kopie", join(base, "wt-c"));
      await mkdir(join(main, "docs", "mockups"), { recursive: true });
      await writeFile(join(main, "docs", "mockups", "alt.html"), "<p>alt</p>");
      for (const wt of ["wt-a", "wt-c"]) {
        await mkdir(join(base, wt, "docs", "mockups"), { recursive: true });
        await writeFile(join(base, wt, "docs", "mockups", "alt.html"), "<p>alt</p>");
      }
      await writeFile(join(base, "wt-a", "docs", "mockups", "skizze.html"), "<p>x</p>");

      const list = await listMockupWorktrees(main);

      expect(list).toEqual([
        { path: main, branch: "main", main: true, sets: 1, changed: 0 },
        { path: join(base, "wt-a"), branch: "mit-entwurf", main: false, sets: 2, changed: 1 },
      ]);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it("kein Git-Repo ⇒ nur der Projektordner", async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), "av-mk-nogit-")));
    try {
      expect(await listMockupWorktrees(dir)).toEqual([{ path: dir, branch: null, main: true, sets: 0, changed: 0 }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
