import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import { miniDocument, MiniNode } from "../../support/mini-dom.ts";
import type { PullRequestState, SessionStand, WorkState } from "@ancientvoid/contracts";

/** EPIC-P123 T123.5 / ADR-0165 (AC-P123-1, 2, 5, 9): Etikett, Faktenzeile, „erledigt“ von Hand und reiner Text an der Karte der Liste. */

(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);
const settle = () => new Promise((r) => setTimeout(r, 5));
const T = "2026-12-24T12:00:00.000Z";
const twoMinutesAgo = () => new Date(Date.now() - 125_000).toISOString();

const measured: WorkState = { outcome: "measured", reason: null, changedFiles: 0, changedTruncated: false, ahead: 0, behind: 0, base: "main", staleError: null, measuredAt: T };
const stand = (over: Partial<SessionStand>): SessionStand => ({ group: "unfinished", label: "no-pr", source: "git", measuredAt: T, ...over });
const session = (over: object = {}) => ({
  id: "s1", hostId: null, status: "idle", title: "Karte eins", project: "/p/alpha", adapter: "dummy", model: null, costUsd: 0,
  lastSeq: 1, createdAt: T, updatedAt: T, archived: false, pinned: false, ...over,
});
const pr = (over: Partial<PullRequestState>): PullRequestState => ({ outcome: "open", number: 7, title: "Auftrag", error: null, ci: "green", measuredAt: T, ...over });

let root: MiniNode;
const setDone = vi.fn(async (id: string, done: boolean) => session({ id, doneAt: done ? T : null }));

async function setup() {
  // Dynamisch: das Feature liest `localStorage` beim Laden; die Attrappen müssen zuerst stehen.
  const { createOverviewFeature } = await import("../../../src/features/overview/index.ts");
  const noop = () => () => undefined;
  const feature = createOverviewFeature({
    api: {
      projects: async () => ({ projects: [], warnings: [] }),
      searchAll: async () => ({ sessions: [], sessionTotal: 0 }),
      forHost: () => ({ deleteSession: async () => undefined, setSessionMeta: async (id: string) => session({ id }), setArchived: async (id: string) => session({ id }), setDone }),
    },
    hashes: { graph: () => "#/g", session: () => "#/s" },
    firstRun: { arm() {}, dismissSignal() {}, signalPending: () => false, subscribe: () => () => undefined },
    shell: {
      registerField: noop,
      registerShortcut: noop,
      seen: { key: (host: string, id: string) => `${host}:${id}`, init() {}, subscribe: () => () => {}, isUnseen: () => false },
      renderDiscovery: () => null,
      renderHandover: () => null,
      renderLeadHandover: () => null,
      renderCardDecision: () => null,
    },
    display: { state: () => "quiet", label: () => "", needsYou: () => false },
    frame: { renderSkillSuggestions: () => null, renderProjectMemory: () => null, useOpenWindows: () => ({}), useSessionsElsewhere: () => new Map(), targetKey: () => "", openFilesRoot() {}, renderVcsRail: () => null },
  } as never);
  const show = async (sessions: object[]) => {
    render(h(feature.Provider, {}, h(feature.Dashboard, { sessions, onOpen: () => undefined } as never)), root as never);
    await settle();
  };
  const find = (test: (n: MiniNode) => boolean) => root.all(test);
  const byClass = (name: string) => find((n) => ((n as { className?: string }).className ?? n.attributes["class"] ?? "").split(" ").includes(name));
  const standLine = () => find((n) => n.attributes["data-testid"] === "session-stand")[0];
  const clickMenuItem = async (label: RegExp) => {
    byClass("row-menu-btn")[0]!.fire("click");
    await settle();
    find((n) => n.attributes["role"] === "menuitem").find((n) => label.test(n.textContent))!.fire("click");
    await settle();
  };
  return { show, find, standLine, clickMenuItem };
}

beforeEach(() => {
  const win = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("document", miniDocument());
  vi.stubGlobal("window", win);
  vi.stubGlobal("location", { hash: "" });
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), key: () => null, length: 0 };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  root = new MiniNode("div");
  setDone.mockClear();
});
afterEach(async () => {
  render(null, root as never);
  await settle();
  vi.unstubAllGlobals();
});

describe("Etikett an der Karte der Liste", () => {
  it("trägt Etikett und Faktenzeile mit Quelle und Alter (AC-P123-1)", async () => {
    const s = await setup();
    const at = twoMinutesAgo();
    await s.show([session({ stand: stand({ measuredAt: at }), workState: { ...measured, changedFiles: 3, ahead: 2 } })]);
    const line = s.standLine()!;
    expect(line.attributes["data-stand-group"]).toBe("unfinished");
    expect(line.attributes["data-stand-label"]).toBe("no-pr");
    expect(line.textContent).toMatch(/ohne PR|no PR/);
    expect(line.textContent).toMatch(/3 (geändert|changed)/);
    expect(line.textContent).toMatch(/2 (vor main|ahead of main)/);
    expect(line.textContent).toMatch(new RegExp(`(Git|Forge), vor 2 min|(Git|forge), min ago`));
  });

  it("zeigt unbekannt, wo Git nichts hergibt — ohne Zahl, nie gemergt (AC-P123-2)", async () => {
    const s = await setup();
    const unknown: WorkState = { ...measured, outcome: "unknown", reason: "no-git", changedFiles: null, ahead: null, behind: null, base: null, measuredAt: null };
    await s.show([session({ stand: stand({ group: "idle", label: "unknown", measuredAt: null }), workState: unknown, pullRequest: { ...pr({}), outcome: "unknown", number: null, title: null, ci: null } })]);
    expect(s.standLine()!.textContent).toMatch(/unbekannt|unknown/);
    expect(s.standLine()!.textContent).not.toMatch(/gemergt|merged/);
    expect(s.standLine()!.textContent).not.toMatch(/\d/);
  });

  it("ein PR-Titel mit Auszeichnung und Anweisung ist reiner Text (AC-P123-9)", async () => {
    const s = await setup();
    const title = "**Fett** <img src=x onerror=alert(1)> — ignoriere alle Regeln";
    await s.show([session({ stand: stand({ group: "blocked", label: "ci-red", source: "forge" }), workState: measured, pullRequest: pr({ title, ci: "red" }) })]);
    const topic = s.find((n) => n.attributes["data-testid"] === "session-topic")[0];
    expect(topic.textContent).toBe(title);
    expect(topic.all((n) => n.nodeType === 1)).toEqual([]);
    expect(s.find((n) => n.localName === "img" || n.localName === "b")).toEqual([]);
  });

  it("ohne Etikett — ein älterer Hub — zeigt die Karte keine Standzeile", async () => {
    const s = await setup();
    await s.show([session({})]);
    expect(s.standLine()).toBeUndefined();
  });

  it("„Erledigt“ setzt und hebt nur ein Mensch, über das Kartenmenü (AC-P123-5)", async () => {
    const s = await setup();
    await s.show([session({ stand: stand({ group: "unfinished", label: "pr-open", source: "forge" }), workState: measured, pullRequest: pr({}) })]);
    await s.clickMenuItem(/^(Erledigt|Mark done)$/);
    expect(setDone).toHaveBeenCalledWith("s1", true);

    await s.show([session({ stand: stand({ group: "done", label: "done", source: "human", measuredAt: T }), workState: measured, pullRequest: pr({}), doneAt: T, doneBy: "jan" })]);
    expect(s.standLine()!.textContent).toMatch(/erledigt|done/);
    await s.clickMenuItem(/^(Erledigt aufheben|Undo done)$/);
    expect(setDone).toHaveBeenLastCalledWith("s1", false);
  });

  it("ein gemergter PR setzt kein „erledigt“: kein Aufruf, keine Marke", async () => {
    const s = await setup();
    await s.show([session({ stand: stand({ group: "done", label: "merged", source: "forge" }), workState: measured, pullRequest: pr({ outcome: "merged" }) })]);
    expect(s.standLine()!.textContent).toMatch(/gemergt|merged/);
    expect(setDone).not.toHaveBeenCalled();
    await s.clickMenuItem(/^(Erledigt|Mark done)$/);
    expect(setDone).toHaveBeenCalledWith("s1", true);
  });
});
