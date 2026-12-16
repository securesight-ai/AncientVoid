import { describe, expect, it } from "vitest";
import { groupProjects, projectLabel } from "../../../src/features/new-session/application/project-groups.ts";
import type { NewSessionProject } from "../../../src/features/new-session/application/ports.ts";

const p = (name: string, extra: Partial<NewSessionProject> = {}): NewSessionProject => ({ name, path: `/repos/${name}`, branch: "main", ...extra });

describe("groupProjects (BUG-0388)", () => {
  it("hängt Worktrees als Varianten unter ihren Haupt-Checkout, in der Reihenfolge der Liste", () => {
    const main = p("AncientVoid");
    const feat = p("av-feat", { branch: "feat/x", isWorktree: true, worktreeOf: main.path });
    const other = p("custom-rag");
    const groups = groupProjects([main, p("av-docs", { isWorktree: true, worktreeOf: main.path }), other, feat]);
    expect(groups).toEqual([
      { main, worktrees: [p("av-docs", { isWorktree: true, worktreeOf: main.path }), feat], worktree: false },
      { main: other, worktrees: [], worktree: false },
    ]);
  });

  it("lässt einen Worktree ohne Hauptprojekt in der Liste oben, aber gekennzeichnet", () => {
    const solo = p("solo", { isWorktree: true, worktreeOf: null });
    const lost = p("lost", { isWorktree: true, worktreeOf: "/repos/nicht-gelistet" });
    expect(groupProjects([lost, solo])).toEqual([
      { main: lost, worktrees: [], worktree: true },
      { main: solo, worktrees: [], worktree: true },
    ]);
  });

  it("benennt jeden Eintrag so, dass die Option ohne optgroup-Label trägt", () => {
    const main = p("AncientVoid");
    const [gruppe] = groupProjects([main, p("av-feat", { branch: "feat/x", isWorktree: true, worktreeOf: main.path })]);
    expect(gruppe!.worktrees.map((w) => projectLabel(w))).toEqual(["av-feat (feat/x)"]);
    expect(projectLabel(p("ohne-branch", { branch: null }))).toBe("ohne-branch");
  });

  it("ändert nichts für eine Liste ohne Worktree-Merkmale (älterer Hub)", () => {
    const list = [p("a"), p("b", { branch: null })];
    expect(groupProjects(list).map((g) => [g.main, g.worktrees, g.worktree])).toEqual([[list[0], [], false], [list[1], [], false]]);
  });
});
