import { describe, expect, it } from "vitest";
import type { SessionStand, WorkState } from "@ancientvoid/contracts";
import { blockedTitles, groupRank, projectRank, sessionTopic, standCounts, standFacts } from "../../../src/features/overview/domain/stand.ts";

/** EPIC-P123 T123.5 / ADR-0165: was die PWA aus dem gelieferten Etikett formt — Zahlen nur aus Messwerten, Sortierung nach Gruppen. */

const T = "2026-12-24T12:00:00.000Z";
const measured: WorkState = {
  outcome: "measured",
  reason: null,
  changedFiles: 0,
  changedTruncated: false,
  ahead: 0,
  behind: 0,
  base: "main",
  staleError: null,
  measuredAt: T,
};
const unknown: WorkState = { ...measured, outcome: "unknown", reason: "no-git", changedFiles: null, ahead: null, behind: null, base: null, measuredAt: null };
const stand = (over: Partial<SessionStand> = {}): SessionStand => ({ group: "unfinished", label: "no-pr", source: "git", measuredAt: T, ...over });
/** Eine Session, die nur ihr Etikett trägt — so lesen Zählen und Sortieren. */
const of = (group: SessionStand["group"]) => ({ stand: stand({ group }) });

describe("standFacts", () => {
  it("nennt geänderte Dateien und Commits vor main nur aus gemessenen Werten", () => {
    expect(standFacts({ stand: stand(), workState: { ...measured, changedFiles: 3, ahead: 2 } })).toEqual([
      { kind: "changed", count: 3, truncated: false },
      { kind: "ahead", count: 2 },
    ]);
    expect(standFacts({ stand: stand({ group: "idle", label: "unknown", measuredAt: null }), workState: unknown })).toEqual([]);
    expect(standFacts({ stand: stand(), workState: { ...measured, changedFiles: 500, changedTruncated: true } })).toEqual([{ kind: "changed", count: 500, truncated: true }]);
  });

  it("nennt PR-Nummer und CI, wenn der Forge sie liefert; ohne PR keine Zahl", () => {
    const pr = { outcome: "open", number: 7, title: "Auftrag", error: null, ci: "red", measuredAt: T } as const;
    expect(standFacts({ stand: stand({ group: "blocked", label: "ci-red", source: "forge" }), workState: measured, pullRequest: { ...pr, ci: null } })).toEqual([{ kind: "pr", number: 7, ci: null }]);
    expect(standFacts({ stand: stand({ group: "blocked", label: "ci-red", source: "forge" }), workState: measured, pullRequest: pr })).toEqual([{ kind: "pr", number: 7, ci: "red" }]);
    expect(standFacts({ stand: stand(), workState: measured, pullRequest: { ...pr, outcome: "none", number: null, title: null, ci: null } })).toEqual([]);
  });

  it("eine misslungene Messung steht nur an der Quelle, die das Etikett gesetzt hat", () => {
    const staleGit = { ...measured, changedFiles: 2, staleError: "timeout" } as const;
    expect(standFacts({ stand: stand(), workState: staleGit })).toEqual([{ kind: "changed", count: 2, truncated: false }, { kind: "stale", source: "git", error: "timeout" }]);
    expect(standFacts({ stand: stand({ group: "idle", label: "ready", source: "none", measuredAt: null }), workState: staleGit })).toEqual([{ kind: "changed", count: 2, truncated: false }]);
    const prStale = { outcome: "open", number: 7, title: "Auftrag", error: "rate-limited", ci: "green", measuredAt: T } as const;
    expect(standFacts({ stand: stand({ group: "unfinished", label: "pr-open", source: "forge" }), workState: measured, pullRequest: prStale })).toEqual([
      { kind: "pr", number: 7, ci: "green" },
      { kind: "stale", source: "forge", error: "rate-limited" },
    ]);
  });
});

describe("Thema und Gruppen", () => {
  it("der offene PR ist das Thema; ein gemergter oder fehlender PR ist keins", () => {
    expect(sessionTopic({ pullRequest: { outcome: "open", number: 7, title: "**Fett** und <b>mehr</b>", error: null, ci: null, measuredAt: T } })).toBe("**Fett** und <b>mehr</b>");
    expect(sessionTopic({ pullRequest: { outcome: "merged", number: 7, title: "Alt", error: null, ci: null, measuredAt: T } })).toBeNull();
    expect(sessionTopic({})).toBeNull();
  });

  it("Reihenfolge der Gruppen: Blockiert, Läuft, Unfertig, Fertig, Still; ohne Etikett wie Still", () => {
    expect([stand({ group: "blocked" }), stand({ group: "running" }), stand({ group: "unfinished" }), stand({ group: "done" }), stand({ group: "idle" })].map((s) => groupRank(s))).toEqual([0, 1, 2, 3, 4]);
    expect(groupRank(undefined)).toBe(5);
    expect(projectRank([of("idle"), of("unfinished"), of("done")])).toBe(2);
    expect(projectRank([{ stand: undefined }])).toBe(5);
  });

  it("gezählt wird je Gruppe, Still nicht", () => {
    expect(standCounts([of("blocked"), of("blocked"), of("unfinished"), of("running"), of("done"), of("idle"), { stand: undefined }])).toEqual({
      blocked: 2,
      running: 1,
      unfinished: 1,
      done: 1,
    });
  });

  it("höchstens drei blockierte Titel, darüber die Zahl", () => {
    const blocked = (i: number) => ({ stand: stand({ group: "blocked" }), title: `Karte ${i}`, project: "/p/alpha" });
    expect(blockedTitles([blocked(1), blocked(2), { stand: stand(), title: "offen", project: "/p/alpha" }])).toEqual({ titles: ["Karte 1", "Karte 2"], more: 0 });
    expect(blockedTitles([1, 2, 3, 4, 5].map(blocked))).toEqual({ titles: ["Karte 1", "Karte 2", "Karte 3"], more: 2 });
    expect(blockedTitles([{ stand: stand({ group: "blocked" }), project: "/p/ohne-titel" }])).toEqual({ titles: ["/p/ohne-titel"], more: 0 });
  });
});
