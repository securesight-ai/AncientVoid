import { describe, expect, it } from "vitest";
import type { EntireCheckpoint, EntireTrail, GitGraphCommit } from "@ancientvoid/contracts";
import { CheckpointBody } from "../../../src/features/git-graph/presentation/CheckpointDetails.tsx";
import { CheckpointBadges, formatAt, TrailBand, TrailEntry, TrailStatus } from "../../../src/features/git-graph/presentation/TrailBand.tsx";
import type { TrailBandModel } from "../../../src/features/git-graph/domain/trail-model.ts";
import { tGitGraph } from "../../../src/features/git-graph/i18n.ts";

/** EPIC-P91 T91.9/T91.11: Darstellung ohne DOM — die Komponenten haben keine Hooks. */
type Node = { type: unknown; props: Record<string, unknown> };

/** Führt Komponenten-Vnodes aus, bis nur noch Elemente und Text übrig sind. */
function expand(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== "object") return node;
  const { type, props } = node as Node;
  if (typeof type === "function") return expand((type as (p: unknown) => unknown)(props));
  return { type, props: { ...props, children: expand(props.children) } };
}
function elements(tree: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(tree)) tree.forEach((child) => elements(child, out));
  else if (tree && typeof tree === "object") {
    out.push(tree as Node);
    elements((tree as Node).props.children, out);
  }
  return out;
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" ? text((tree as Node).props.children) : "";
}
const byTestId = (tree: unknown, id: string) => elements(tree).filter((n) => n.props["data-testid"] === id);

const SHA = "a".repeat(40);
const commit: GitGraphCommit = { sha: SHA, shortSha: "aaaaaaa", parents: [], author: "a", date: "2026-11-29T00:00:00Z", subject: "Fix", refs: [], files: [{ path: "src/fix.ts", status: "M" }], checkpoints: ["a3b2c4d5e6f7"] };
const trail: EntireTrail = {
  id: "t7",
  number: 7,
  title: "Ralph dark: BUG-1",
  intent: "<img src=x onerror=alert(1)>",
  status: "open",
  phase: "building",
  url: "javascript:alert(1)",
  changes: [],
};
const band: TrailBandModel = {
  key: "7:ralph/BUG-1",
  trail,
  tipSha: SHA,
  change: {
    number: 12,
    branch: "ralph/BUG-1",
    base: "main",
    status: "open",
    mergeable: false,
    gates: [{ key: "approvals", type: "approvals", blocking: true, status: "completed", outcome: "failed", rationale: "1 Freigabe fehlt", findings: 2, reviewers: [{ login: "kai", state: "pending" }] }],
  },
};

describe("Checkpoint-Abzeichen (AC-P91-7)", () => {
  it("je Trailer eine Taste, die genau diese ID öffnet — ohne jede Entire-Angabe", () => {
    const opened: string[] = [];
    const tree = expand(CheckpointBadges({ ids: ["a3b2c4d5e6f7", "--help"], onOpen: (id) => opened.push(id) }));
    const badges = byTestId(tree, "checkpoint-badge");
    expect(badges.map((b) => b.props["data-checkpoint"])).toEqual(["a3b2c4d5e6f7", "--help"]);
    expect(badges.every((b) => b.type === "button" && b.props.type === "button")).toBe(true);
    for (const badge of badges) (badge.props.onClick as () => void)();
    expect(opened).toEqual(["a3b2c4d5e6f7", "--help"]);
  });
});

describe("Trail-Band", () => {
  const render = (extra: Partial<Parameters<typeof TrailBand>[0]> = {}) => expand(TrailBand({ band, color: "var(--accent)", load: undefined, unplaced: [], ...extra }));

  it("zeigt Absicht, Status, Gates, Findings, Approvals und das Dark-Abzeichen", () => {
    const tree = render();
    const seen = text(tree);
    for (const part of ["#7 Ralph dark: BUG-1", "ralph/BUG-1 → main", "open", "building", tGitGraph("git-graph.trail_not_mergeable"), "approvals", "failed", "1 Freigabe fehlt", `${tGitGraph("git-graph.trail_findings")} 2`, "kai: pending"]) expect(seen).toContain(part);
    expect(byTestId(tree, "trail-dark")).toHaveLength(1);
    expect(byTestId(render({ band: { ...band, trail: { ...trail, title: "von Hand" } } }), "trail-dark")).toHaveLength(0);
  });

  it("rendert fremde Texte nur als Text und verlinkt nur https; kein Schreibknopf", () => {
    const tree = render();
    expect(text(tree)).toContain("<img src=x onerror=alert(1)>");
    expect(elements(tree).filter((n) => n.type === "img" || n.props.dangerouslySetInnerHTML !== undefined)).toEqual([]);
    expect(elements(tree).filter((n) => n.type === "a" || n.type === "button" || n.type === "form" || n.type === "input")).toEqual([]);
    const links = elements(render({ band: { ...band, change: { ...band.change!, url: "https://entire.io/t/7" } } })).filter((n) => n.type === "a");
    expect(links.map((a) => [a.props.href, a.props.rel])).toEqual([["https://entire.io/t/7", "noopener noreferrer"]]);
  });

  it("Einträge ohne Commit-Zeile, unlesbare, unvollständig und gekappt bleiben sichtbar", () => {
    const unplaced = [
      { bandKey: band.key, branch: "ralph/BUG-1", commit: null, entry: { kind: "review", at: "kein Datum", findings: 3 } },
      { bandKey: band.key, branch: "ralph/BUG-1", commit: null, entry: { kind: "neu", at: "", unreadable: true as const } },
      { bandKey: band.key, branch: "ralph/BUG-1", commit: null, entry: { kind: "commit", at: "", commitSha: "f".repeat(40) } },
    ];
    const tree = render({
      band: { ...band, tipSha: null, trail: { ...trail, incomplete: "Zeitbudget erschöpft" } },
      load: { state: "ready", timeline: { ok: true, entries: unplaced.map((u) => u.entry), incomplete: true, truncated: true, fetchedAt: "x" } },
      unplaced,
    });
    const seen = text(tree);
    for (const part of [`${tGitGraph("git-graph.timeline_unplaced")} (3)`, "kein Datum", "neu", tGitGraph("git-graph.trail_unreadable"), "Commit fffffff", tGitGraph("git-graph.timeline_incomplete"), tGitGraph("git-graph.timeline_truncated"), tGitGraph("git-graph.trail_branch_missing"), "Zeitbudget erschöpft"]) expect(seen).toContain(part);
    expect(byTestId(tree, "trail-entry")).toHaveLength(3);
  });

  it("eine fehlgeschlagene Timeline nennt den Grund; ein Trail ohne Branch auch", () => {
    expect(text(render({ load: { state: "failed", message: "Entire nicht verbunden: keine Antwort" } }))).toContain("keine Antwort");
    expect(text(render({ band: { key: "7:", trail, change: null, tipSha: null } }))).toContain(tGitGraph("git-graph.trail_no_branch"));
  });

  it("im Blatt nennt jeder Eintrag seinen Commit und bietet dessen Checkpoint an", () => {
    const opened: [string, string][] = [];
    const item = { bandKey: band.key, branch: "ralph/BUG-1", commit, entry: { kind: "commit", at: "2026-11-29T09:00:00Z", commitSha: SHA, additions: 3, deletions: 1, agents: ["Claude Code"] } };
    const tree = render({ placed: [{ item, color: "var(--accent)" }], onCheckpoint: (id, sha) => opened.push([id, sha]) });
    const [entry] = byTestId(tree, "trail-entry");
    expect(entry!.props.style).toBe("--lane:var(--accent)");
    expect(text(entry)).toContain("aaaaaaa Fix");
    expect(text(entry)).toContain("+3 −1");
    (byTestId(entry, "checkpoint-badge")[0]!.props.onClick as () => void)();
    expect(opened).toEqual([["a3b2c4d5e6f7", SHA]]);
    // Am PC steht der Eintrag an der Zeile: kein doppelter Commit, kein zweites Abzeichen.
    const inRow = expand(TrailEntry({ item, color: "var(--accent)" }));
    expect(text(inRow)).not.toContain("aaaaaaa Fix");
    expect(byTestId(inRow, "checkpoint-badge")).toHaveLength(0);
  });

  it("eine unlesbare Zeitangabe bleibt wörtlich statt zu werfen", () => {
    expect(formatAt("gestern")).toBe("gestern");
    expect(formatAt("2026-11-29T09:00:00Z")).not.toContain("T09");
  });

  it("AC-P91-8: der Stand nennt „nicht verbunden“ wörtlich und eine gekappte Liste", () => {
    expect(text(expand(TrailStatus({ view: { status: "unavailable", message: "Entire nicht verbunden: nicht angemeldet." } })))).toBe("Entire nicht verbunden: nicht angemeldet.");
    const ready = text(expand(TrailStatus({ view: { status: "ready", report: { ok: true, repo: "gh/acme/app", trails: [trail], truncated: true, fetchedAt: "2026-11-29T10:00:00Z" }, timelines: new Map() } })));
    expect(ready).toContain("gh/acme/app");
    expect(ready).toContain(tGitGraph("git-graph.entire_truncated"));
  });
});

describe("Checkpoint-Details", () => {
  const checkpoint: EntireCheckpoint = { ok: true, id: "a3b2c4d5e6f7", branch: "ralph/BUG-1", fetchedAt: "x", sessions: [{ sessionId: "s", agent: "Claude Code", model: "opus", tokens: { input: 11, output: 22, cacheRead: 33, cacheCreation: 44, apiCalls: 55 } }] };

  it("zeigt Agent, Modell, Token von Entire und die Dateien aus dem Git-Commit", () => {
    const opened: string[] = [];
    const tree = expand(CheckpointBody({ id: checkpoint.id, commit, state: { status: "ready", checkpoint }, onOpenFile: (path) => opened.push(path), onClose: () => undefined }));
    const seen = text(tree);
    for (const part of ["Claude Code", "opus", "11", "22", "33", "44", "55", "src/fix.ts"]) expect(seen).toContain(part);
    const file = elements(byTestId(tree, "checkpoint-files")).find((n) => n.type === "button")!;
    (file.props.onClick as () => void)();
    expect(opened).toEqual(["src/fix.ts"]);
  });

  it("AC-P91-8: ohne Entire bleiben ID, Commit und Dateien; der Grund steht da", () => {
    const tree = expand(CheckpointBody({ id: "a3b2c4d5e6f7", commit, state: { status: "unavailable", message: "Entire nicht verbunden: nicht angemeldet." }, onOpenFile: null, onClose: () => undefined }));
    expect(text(byTestId(tree, "checkpoint-unavailable"))).toBe("Entire nicht verbunden: nicht angemeldet.");
    expect(text(tree)).toContain("a3b2c4d5e6f7");
    expect(text(byTestId(tree, "checkpoint-files"))).toContain("src/fix.ts");
    expect(byTestId(tree, "checkpoint-session")).toHaveLength(0);
  });
});
