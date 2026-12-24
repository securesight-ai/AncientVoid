import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPollLoop } from "../../../src/features/fleet/application/poll-loop.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useFolderListing } = await import("../../../src/features/files/application/use-folder-listing.ts");

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let doc: EventTarget & { visibilityState: string };
let sight: (onScreen: boolean) => void;

beforeEach(() => {
  vi.useFakeTimers();
  doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", doc);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(fn: (entries: { isIntersecting: boolean }[]) => void) {
        sight = (isIntersecting) => fn([{ isIntersecting }]);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(slowMs = 0) {
  const names = ["a.ts"];
  let open = 0;
  const stats = { most: 0 };
  const codeTree = vi.fn(async (_t: string, _p: string, offset = 0) => {
    stats.most = Math.max(stats.most, ++open);
    if (slowMs) await new Promise((r) => setTimeout(r, slowMs));
    open -= 1;
    return { offset, entries: names.map((path) => ({ path })), nextOffset: null };
  });
  const api = { codeTree } as never;
  const view = renderHook(() => {
    const listing = useFolderListing(api, "t", "", false);
    // Ohne DOM: das Element, das sonst Preact einhängt.
    (listing.root as { current: unknown }).current = {};
    return listing;
  }, { createPollLoop });
  const shown = () => (view.rerender(), view.result.pages.flatMap((p) => p.entries.map((e) => e.path)));
  const show = (state: string) => {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  return { view, codeTree, names, stats, shown, show };
}

describe("Ordner im Dateibaum: Auffrischen", () => {
  it("eine neue Datei erscheint von selbst, bei höchstens vier Abrufen je Minute", async () => {
    const s = setup();
    await tick(1);
    expect(s.shown()).toEqual(["a.ts"]);
    s.names.push("neu.ts");
    await tick(15_000);
    expect(s.shown()).toEqual(["a.ts", "neu.ts"]);
    await tick(44_000);
    expect(s.codeTree.mock.calls.length).toBeLessThanOrEqual(4);
    s.view.unmount();
  });

  it("nie überlappend, auch wenn der Ordner langsamer liest als der Takt", async () => {
    const s = setup(20_000);
    await tick(120_000);
    expect(s.stats.most).toBe(1);
    s.view.unmount();
  });

  it("verdecktes Fenster: Ruhe, beim Zurückkehren sofort genau einmal", async () => {
    const s = setup();
    await tick(1);
    s.show("hidden");
    s.codeTree.mockClear();
    await tick(120_000);
    expect(s.codeTree).not.toHaveBeenCalled();
    s.names.push("neu.ts");
    s.show("visible");
    await tick(1);
    expect(s.codeTree).toHaveBeenCalledTimes(1);
    expect(s.shown()).toContain("neu.ts");
    s.view.unmount();
  });

  it("aus dem Blick gescrollt: Ruhe, beim Zurückscrollen sofort", async () => {
    const s = setup();
    await tick(1);
    sight(false);
    s.codeTree.mockClear();
    await tick(60_000);
    expect(s.codeTree).not.toHaveBeenCalled();
    sight(true);
    await tick(1);
    expect(s.codeTree).toHaveBeenCalledTimes(1);
    s.view.unmount();
  });

  it("nach dem Weiterblättern bleiben alle Seiten stehen; Aushängen beendet den Abruf", async () => {
    const s = setup();
    await tick(1);
    await s.view.result.loadMore(1);
    s.codeTree.mockClear();
    await tick(60_000);
    s.view.rerender();
    expect(s.view.result.pages).toHaveLength(2);
    expect(s.codeTree).not.toHaveBeenCalled();
    s.view.unmount();
    s.show("hidden");
    s.show("visible");
    await tick(60_000);
    expect(s.codeTree).not.toHaveBeenCalled();
  });
});
