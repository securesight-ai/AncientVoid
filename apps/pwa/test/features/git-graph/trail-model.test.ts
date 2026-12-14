import { describe, expect, it } from "vitest";
import type { EntireTimelineEntry, EntireTrail, GitGraphCommit } from "@ancientvoid/contracts";
import { isDarkTrail, isQueryableCheckpoint, matchCommit, placeTimelines, safeLink, trailBands, type TimelineLoad } from "../../../src/features/git-graph/domain/trail-model.ts";

/** EPIC-P91 T91.11 (ADR-0132): Zuordnung der Entire-Daten zum Graphen. */
const commit = (sha: string, refs: string[] = []): GitGraphCommit => ({ sha, shortSha: sha.slice(0, 7), parents: [], author: "a", date: "2026-11-29T00:00:00Z", subject: sha.slice(0, 7), refs, files: [] });
const A = "a".repeat(40);
const B = "b".repeat(40);
const C = `${"b".repeat(8)}${"c".repeat(32)}`;
const trail = (number: number, branches: string[], title = "T"): EntireTrail => ({ id: `t${number}`, number, title, intent: "", status: "open", changes: branches.map((branch, i) => ({ number: i, branch, status: "open" })) });
const ready = (entries: EntireTimelineEntry[]): TimelineLoad => ({ state: "ready", timeline: { ok: true, entries, incomplete: false, truncated: false, fetchedAt: "x" } });

describe("Trail-Bänder", () => {
  it("je Branch ein Band; die Spitze ist der neueste Commit mit lokalem oder origin-Ref", () => {
    const commits = [commit(A, ["origin/feat/x"]), commit(B, ["feat/x", "main"])];
    expect(trailBands([trail(1, ["feat/x", "main", "weg"])], commits).map((b) => [b.change?.branch, b.tipSha])).toEqual([
      ["feat/x", A],
      ["main", B],
      ["weg", null],
    ]);
  });

  it("ein Trail ohne Branch in diesem Repo bleibt als Band erhalten", () => {
    expect(trailBands([{ ...trail(2, []), incomplete: "Zeitbudget erschöpft" }], [])).toEqual([expect.objectContaining({ key: "2:", change: null, tipSha: null })]);
  });
});

describe("Timeline → Commit-Zeilen", () => {
  it("ordnet nur volle oder eindeutige Kurz-SHAs zu", () => {
    const commits = [commit(B), commit(C)];
    expect(matchCommit(B, commits)?.sha).toBe(B);
    expect(matchCommit("bbbbbbbbc", commits)?.sha).toBe(C);
    expect(matchCommit("bbbbbbb", commits)).toBeNull();
    expect(matchCommit("bbb", [commit(B)])).toBeNull();
    expect(matchCommit(undefined, commits)).toBeNull();
  });

  it("verwirft keinen Eintrag: ohne Zeile, ohne SHA und unlesbar bleiben im Band", () => {
    const commits = [commit(A, ["feat/x"])];
    const bands = trailBands([trail(1, ["feat/x"])], commits);
    const entries: EntireTimelineEntry[] = [
      { kind: "commit", at: "1", commitSha: A },
      { kind: "commit", at: "2", commitSha: B },
      { kind: "review", at: "3" },
      { kind: "neu", at: "", unreadable: true },
    ];
    const placed = placeTimelines(bands, new Map([["1:feat/x", ready(entries)]]), commits);
    expect(placed.byBand.get("1:feat/x")!.map((i) => [i.entry.kind, i.commit?.sha ?? null])).toEqual([
      ["commit", A],
      ["commit", null],
      ["review", null],
      ["neu", null],
    ]);
    expect([...placed.bySha.keys()]).toEqual([A]);
  });

  it("zwei Branches an derselben Zeile bleiben beide sichtbar; ladende Timelines zählen nicht", () => {
    const commits = [commit(A)];
    const bands = trailBands([trail(1, ["x", "y", "z"])], commits);
    const entry: EntireTimelineEntry = { kind: "commit", at: "1", commitSha: A };
    const placed = placeTimelines(bands, new Map<string, TimelineLoad>([["1:x", ready([entry])], ["1:y", ready([entry])], ["1:z", { state: "loading" }]]), commits);
    expect(placed.bySha.get(A)!.map((i) => i.branch)).toEqual(["x", "y"]);
    expect(placed.byBand.has("1:z")).toBe(false);
  });
});

describe("Fremde Daten", () => {
  it("Dark-Lauf nur mit Titel- und Branch-Präfix", () => {
    expect(isDarkTrail("Ralph dark: BUG-1", "ralph/BUG-1")).toBe(true);
    expect(isDarkTrail("Ralph dark: BUG-1", "feat/x")).toBe(false);
    expect(isDarkTrail("BUG-1", "ralph/BUG-1")).toBe(false);
    expect(isDarkTrail("Notiz: Ralph dark: x", "ralph/x")).toBe(false);
  });

  it("verlinkt nur https", () => {
    expect(safeLink("https://entire.io/x")).toBe("https://entire.io/x");
    for (const url of ["http://entire.io", "javascript:alert(1)", "data:text/html,x", "//evil.test", undefined]) expect(safeLink(url)).toBeUndefined();
  });

  it("fragt nur IDs in vereinbarter Form ab", () => {
    expect(isQueryableCheckpoint("a3b2c4d5e6f7")).toBe(true);
    expect(isQueryableCheckpoint("01M8MA2994ZYBZMZSSV81C6W25")).toBe(true);
    for (const id of ["--help", "a3b2c4d5e6f", "A3B2C4D5E6F7", "01M8MA2994ZYBZMZSSV81C6W25X", "a3b2c4d5e6f7 x"]) expect(isQueryableCheckpoint(id)).toBe(false);
  });
});
