import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyEdgeHide, edgeHideOn, installEdgeHide, subscribeEdgeHide } from "../../src/app/edge-hide.ts";

/** EPIC-P128 T128.24 (AC-P128-21): ab Werk aus, nur mit Maus wirksam, andere Fenster folgen. */
let store: Map<string, string>;
let shown: string | undefined;
let mouse: boolean;
let onStorage: (e: { key: string | null }) => void;
let onMouse: () => void;
beforeEach(() => {
  store = new Map();
  mouse = true;
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("document", { documentElement: { setAttribute: (_: string, v: string) => void (shown = v) } });
  vi.stubGlobal("window", { addEventListener: (_: string, fn: typeof onStorage) => void (onStorage = fn) });
  vi.stubGlobal("matchMedia", () => ({ get matches() { return mouse; }, addEventListener: (_: string, fn: () => void) => void (onMouse = fn) }));
});
afterEach(() => vi.unstubAllGlobals());

it("ist ab Werk aus und speichert nur das An", () => {
  installEdgeHide();
  expect(shown).toBe("off");
  applyEdgeHide(true);
  expect(shown).toBe("on");
  expect([...store]).toEqual([["ancientvoid.edgeHide", "1"]]);
  applyEdgeHide(false);
  expect(shown).toBe("off");
  expect(store.size).toBe(0);
});

it("ohne Maus bleibt alles sichtbar, die Wahl bleibt gespeichert", () => {
  mouse = false;
  installEdgeHide();
  applyEdgeHide(true);
  expect(edgeHideOn()).toBe(true);
  expect(shown).toBe("off");
  mouse = true;
  onMouse();
  expect(shown).toBe("on");
});

it("folgt dem Schalter in einem anderen Fenster", () => {
  installEdgeHide();
  const seen = vi.fn();
  const off = subscribeEdgeHide(seen);
  store.set("ancientvoid.edgeHide", "1");
  onStorage({ key: "ancientvoid.theme" });
  expect(seen).not.toHaveBeenCalled();
  onStorage({ key: "ancientvoid.edgeHide" });
  expect(shown).toBe("on");
  expect(seen).toHaveBeenCalledOnce();
  off();
});
