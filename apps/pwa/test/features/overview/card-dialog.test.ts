import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import { useState } from "preact/hooks";
import { miniDocument, MiniNode } from "../../support/mini-dom.ts";

/** BUG-0465: die Karte wechselt die Gruppe und wird neu eingehängt — der offene Dialog samt Eingabe bleibt. */

// Ohne requestAnimationFrame plant Preact Effekte mit einem Ersatz-Timer (35 ms und mehr); er feuerte erst, wenn die
// Attrappen unten schon abgebaut waren („window is not defined“). So laufen sie im nächsten Takt.
(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);
const settle = () => new Promise((r) => setTimeout(r, 5));
const session = (over: object = {}) => ({
  id: "s1", hostId: null, status: "idle", title: "Wanderstab", project: "/p/alpha", adapter: "dummy", model: null, costUsd: 0,
  lastSeq: 1, createdAt: "2026-12-20T08:00:00.000Z", updatedAt: "2026-12-20T08:00:00.000Z", archived: false, pinned: false, ...over,
});

/** Steht für Übergabe und „Hier weiterarbeiten“: die Eingabe lebt im Dialog selbst. */
function Dialog({ status, onClose }: { status: string; onClose: () => void }) {
  const [text, setText] = useState("");
  return h("dialog", { class: "probe" }, h("textarea", { onInput: (e: { target: { typed: string } }) => setText(e.target.typed) } as never), h("i", {}, text), h("b", {}, status), h("button", { class: "zu", onClick: onClose }));
}

let root: MiniNode;
beforeEach(() => {
  const win = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("document", miniDocument());
  vi.stubGlobal("window", win);
  vi.stubGlobal("location", { hash: "" });
  // Geprüft wird der Wechsel zwischen Gruppen — die gibt es unter „Nach Stand“ (P0079: Standard ist eine Liste).
  const store = new Map<string, string>([["ancientvoid.overview.sort", "stand"]]);
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  root = new MiniNode("div");
});
afterEach(async () => {
  render(null, root as never);
  await settle();
  vi.unstubAllGlobals();
});

async function setup() {
  const { createOverviewFeature } = await import("../../../src/features/overview/index.ts");
  const renderDialog = (p: { session: { status: string }; onClose: () => void }) => h(Dialog, { status: p.session.status, onClose: p.onClose });
  const deleteSession = vi.fn(async () => undefined);
  const feature = createOverviewFeature({
    api: { projects: async () => ({ projects: [], warnings: [] }), searchAll: async () => ({ sessions: [], sessionTotal: 0 }), forHost: () => ({ deleteSession }) },
    hashes: { graph: () => "#/g", session: () => "#/s" },
    firstRun: { arm() {}, dismissSignal() {}, signalPending: () => false, subscribe: () => () => undefined },
    shell: {
      registerField: () => () => undefined,
      registerShortcut: () => () => undefined,
      seen: { key: (host: string, id: string) => `${host}:${id}`, init() {}, subscribe: () => () => {}, isUnseen: () => false },
      renderDiscovery: () => null,
      renderHandover: renderDialog,
      renderLeadHandover: renderDialog,
      renderCardDecision: () => null,
    },
    display: {
      state: (s: { status: string }) => (s.status === "working" ? "working" : s.status === "waiting_approval" ? "approval" : "quiet"),
      label: () => "",
      needsYou: (s: string) => s === "approval",
    },
    frame: { renderSkillSuggestions: () => null, renderProjectMemory: () => null, useOpenWindows: () => ({}), useSessionsElsewhere: () => new Map(), targetKey: () => "", openFilesRoot() {}, renderVcsRail: () => null },
  } as never);
  const show = async (sessions: object[]) => {
    render(h(feature.Provider, {}, h(feature.Dashboard, { sessions, onOpen: () => undefined } as never)), root as never);
    await settle();
  };
  const find = (test: (n: MiniNode) => boolean) => root.all(test);
  const byClass = (name: string) => find((n) => ((n as { className?: string }).className ?? n.attributes["class"] ?? "").split(" ").includes(name));
  const group = () => find((n) => n.localName === "section").map((n) => ((n as { className?: string }).className ?? n.attributes["class"] ?? ""));
  const dialog = () => byClass("probe").map((d) => [d.all((n) => n.localName === "i")[0]!.textContent, d.all((n) => n.localName === "b")[0]!.textContent]);
  const open = async (label: RegExp) => {
    byClass("row-menu-btn")[0]!.fire("click");
    await settle();
    find((n) => n.attributes["role"] === "menuitem" || (n as { role?: string }).role === "menuitem").find((n) => label.test(n.textContent))!.fire("click");
    await settle();
    find((n) => n.localName === "textarea")[0]!.fire("input", { target: { typed: "angefangen" } });
    await settle();
  };
  return { show, group, dialog, open, byClass, find };
}

describe("Dialog aus der Sessionkarte", () => {
  for (const [name, label] of [["Hier weiterarbeiten", /weiterarbeiten|continue/i], ["Übergabe", /übergeben|übergabe|hand/i]] as const)
    it(`${name}: Gruppenwechsel, leere Liste und Rückkehr lassen Dialog und Eingabe stehen`, async () => {
      const s = await setup();
      await s.show([session({ pinned: true })]);
      const before = s.group();
      await s.open(label);
      expect(s.dialog()).toEqual([["angefangen", "idle"]]);

      await s.show([session({ pinned: true, status: "working" })]);
      expect(s.group()).not.toEqual(before);
      // Der Dialog sieht den neuen Stand der Session, die Eingabe bleibt.
      expect(s.dialog()).toEqual([["angefangen", "working"]]);

      await s.show([]);
      expect(s.byClass("session-card")).toHaveLength(0);
      expect(s.dialog()).toEqual([["angefangen", "idle"]]);

      await s.show([session({ status: "waiting_approval" })]);
      expect(s.dialog()).toEqual([["angefangen", "waiting_approval"]]);
      s.byClass("zu")[0]!.fire("click");
      await settle();
      expect(s.dialog()).toEqual([]);
    });

  it("ein Wechsel der Ansicht (Projekte) schließt ihn nicht", async () => {
    const s = await setup();
    await s.show([session({ pinned: true })]);
    await s.open(/weiterarbeiten|continue/i);
    s.find((n) => n.attributes["data-testid"] === "overview-switch-btn")[1]!.fire("click");
    await settle();
    expect(s.byClass("session-card")).toHaveLength(0);
    expect(s.dialog()).toEqual([["angefangen", "idle"]]);
  });
});
