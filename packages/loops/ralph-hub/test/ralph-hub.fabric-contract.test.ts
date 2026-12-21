import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { epicFileOf, gitSource, lockedTasks, readinessProblems, taskIds } from "../src/guard.ts";
import { materializeVirtualTarget, registerVirtualTarget, virtualTargetText } from "../src/virtual-target.ts";

/** EPIC-P96 T96.14 S5b (ADR-0129 Nachtrag 21.12.2026): der Startvertrag eines Fabric-Tasks kommt vom Hub, nicht aus main. */
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
function repo(): string {
  const d = mkdtempSync(join(tmpdir(), "ralph-fab-"));
  dirs.push(d);
  git(d, "init", "-q", "-b", "main");
  writeFileSync(join(d, "a.txt"), "x");
  git(d, "add", ".");
  git(d, "commit", "-q", "-m", "init");
  return d;
}
const CONTRACT = [
  "# FAB-0123456789abcdef0123-task-a — Auth",
  "",
  "**Status:** freigegeben — Fabric-Projekt project-0123456789abcdef0123, Auftrag per API angelegt.",
  "",
  "## Aufgaben",
  "",
  "- [ ] **task-a** Auth bauen",
  "",
  "## Akzeptanzkriterien",
  "",
  "- **REQ-AUTH-001** — Pflicht",
  "",
].join("\n");
const T = "FAB-0123456789abcdef0123-task-a";

describe("virtueller Startvertrag", () => {
  it("ohne Registrierung gibt es keine Datei — Dark startet nicht (Vertrag bleibt Pflicht)", () => {
    const d = repo();
    expect(readinessProblems(gitSource(d, "HEAD"), "FAB-nichts-registriert")[0]).toContain("keine Epic-/Bug-Datei");
  });

  it("mit Registrierung ist das Ziel startbereit; Aufgaben und Pfad kommen aus dem Vertrag", () => {
    const d = repo();
    registerVirtualTarget(T, CONTRACT);
    const src = gitSource(d, "HEAD");
    expect(readinessProblems(src, T)).toEqual([]);
    expect(taskIds(src, T)).toEqual(["task-a"]);
    expect(epicFileOf(src, T)).toBe(`epics/${T}.md`);
    expect(lockedTasks(src, T)).toEqual([]);
  });

  it("ein offenes Menschliches Go im Vertrag blockt den Start wie in jeder Epic-Datei", () => {
    const d = repo();
    registerVirtualTarget("FAB-ffffffffffffffffffff-x", `${CONTRACT}\n- [ ] Menschliches Go\n`);
    expect(readinessProblems(gitSource(d, "HEAD"), "FAB-ffffffffffffffffffff-x").join(" ")).toContain("Menschliches Go");
  });

  it("eine echte Epic-Datei im Basis-Stand gewinnt immer gegen den virtuellen Text", () => {
    const d = repo();
    mkdirSync(join(d, "epics"));
    writeFileSync(join(d, "epics", "FAB-eeeeeeeeeeeeeeeeeeee-real.md"), "# echt\n\n- [ ] **T1** echt\n\n## Akzeptanzkriterien\n\n- ok\n");
    git(d, "add", ".");
    git(d, "commit", "-q", "-m", "epic");
    registerVirtualTarget("FAB-eeeeeeeeeeeeeeeeeeee-real", CONTRACT);
    expect(taskIds(gitSource(d, "HEAD"), "FAB-eeeeeeeeeeeeeeeeeeee-real")).toEqual(["T1"]);
  });

  it("Worktree: Datei liegt da, ist ausgeschlossen — kein status, kein Commit, kein Diff", () => {
    const d = repo();
    registerVirtualTarget(T, CONTRACT);
    const wt = join(mkdtempSync(join(tmpdir(), "ralph-fab-wt-")), "wt");
    dirs.push(join(wt, ".."));
    git(d, "worktree", "add", "-q", "-b", "ralph/x", wt, "HEAD");
    materializeVirtualTarget(wt, T);
    expect(readFileSync(join(wt, "epics", `${T}.md`), "utf8")).toBe(CONTRACT);
    expect(git(wt, "status", "--porcelain")).toBe("");
    git(wt, "add", "-A");
    expect(git(wt, "status", "--porcelain")).toBe("");
    // zweimal: keine doppelte Exclude-Zeile
    materializeVirtualTarget(wt, T);
    const exclude = readFileSync(join(git(wt, "rev-parse", "--git-common-dir").trim() === ".git" ? join(wt, ".git") : join(d, ".git"), "info", "exclude"), "utf8");
    expect(exclude.split("\n").filter((l) => l === `/epics/${T}.md`)).toHaveLength(1);
  });

  it("unbekanntes Ziel: nichts wird geschrieben", () => {
    const d = repo();
    materializeVirtualTarget(d, "FAB-unbekannt");
    expect(existsSync(join(d, "epics"))).toBe(false);
    expect(virtualTargetText("FAB-unbekannt")).toBeNull();
  });
});
