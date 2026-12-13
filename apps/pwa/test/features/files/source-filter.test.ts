import { describe, expect, it } from "vitest";
import {
  activeSessionSources,
  collectSourceRoots,
  filterSourceRoots,
  sessionSourceLabel,
  type SessionSource,
  type SourceRoot,
} from "../../../src/features/files/domain/source-filter.ts";

const session = (partial: Partial<SessionSource> & Pick<SessionSource, "id">): SessionSource => ({
  project: "/repos/av",
  updatedAt: "2026-12-13T10:00:00Z",
  ...partial,
});

describe("activeSessionSources", () => {
  it("lässt archivierte Sessions weg und sortiert nach letzter Aktivität", () => {
    const got = activeSessionSources([
      session({ id: "old", title: "alt", updatedAt: "2026-12-01T00:00:00Z" }),
      session({ id: "arch", title: "weg", archived: true, updatedAt: "2026-12-13T20:00:00Z" }),
      session({
        id: "hot",
        title: "aktuell",
        lastActivity: { text: "x", type: "steer", at: "2026-12-13T18:00:00Z" },
        worktree: { path: "/wt/hot", branch: "feat/x" },
      }),
    ]);
    expect(got.map((s) => s.id)).toEqual(["hot", "old"]);
  });
});

describe("sessionSourceLabel", () => {
  it("hängt den Worktree-Zweig an, sonst nur den Titel", () => {
    expect(sessionSourceLabel(session({ id: "a", title: "P112 M5" }), "Session")).toBe("Session: P112 M5");
    expect(
      sessionSourceLabel(
        session({ id: "b", title: "P112 M5", worktree: { path: "/wt", branch: "feat/p112" } }),
        "Session",
      ),
    ).toBe("Session: P112 M5 · feat/p112");
  });
});

describe("filterSourceRoots", () => {
  const roots: SourceRoot[] = [
    { kind: "session", id: "s1", label: "Session: P112 M5 · feat/p112" },
    { kind: "session", id: "s2", label: "Session: anderes" },
    { kind: "project", path: "/repos/AncientVoid", label: "Projekt: AncientVoid" },
  ];

  it("filtert nach Art und Text (Titel, Zweig, Pfad, Id)", () => {
    expect(filterSourceRoots(roots, "", "all").map((r) => r.kind === "session" ? r.id : r.path)).toEqual([
      "s1",
      "s2",
      "/repos/AncientVoid",
    ]);
    expect(filterSourceRoots(roots, "", "sessions")).toHaveLength(2);
    expect(filterSourceRoots(roots, "", "projects")).toHaveLength(1);
    expect(filterSourceRoots(roots, "p112", "all").map((r) => (r.kind === "session" ? r.id : r.path))).toEqual(["s1"]);
    expect(filterSourceRoots(roots, "ancientvoid", "all")).toHaveLength(1);
    expect(filterSourceRoots(roots, "s2", "all").map((r) => (r.kind === "session" ? r.id : ""))).toEqual(["s2"]);
  });
});

describe("collectSourceRoots", () => {
  it("listet aktive Sessions vor Projekten und setzt den Fokus oben, wenn er fehlt", () => {
    const got = collectSourceRoots(
      [session({ id: "hot", title: "aktuell", worktree: { path: "/wt", branch: "feat/x" } })],
      { id: "focus", label: "Fokus" },
      [{ name: "AncientVoid", path: "/repos/av" }],
      { session: "Session", project: "Projekt", other: "andere Maschine" },
      () => undefined,
    );
    expect(got.map((r) => r.label)).toEqual([
      "Session: Fokus",
      "Session: aktuell · feat/x",
      "Projekt: AncientVoid",
    ]);
  });
});
