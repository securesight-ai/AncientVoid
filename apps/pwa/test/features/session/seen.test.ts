import { afterEach, describe, expect, it, vi } from "vitest";
import { getSeen, markSeen, seenKey } from "../../../src/features/session/infrastructure/seen.ts";

/** T112.104 — Lesestand je Gerät und Session (aus shared/seen.ts in die Session; gleicher KEY wie die Übersicht). */

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe("gesehene Session (T8.6)", () => {
  it("der Schlüssel nennt Host und Session — das Handy hat nicht gelesen, was der PC zeigte", () => {
    expect(seenKey("local", "s1")).toBe("local:s1");
    expect(seenKey("peer", "s1")).not.toBe(seenKey("local", "s1"));
  });

  it("ohne Eintrag und bei kaputtem Eintrag: nichts gesehen", () => {
    fakeStorage();
    expect(getSeen("local:s1")).toBeNull();
    fakeStorage({ "ancientvoid.seen": "{kaputt" });
    expect(getSeen("local:s1")).toBeNull();
    fakeStorage({ "ancientvoid.seen": JSON.stringify({ "local:s1": "47" }) });
    expect(getSeen("local:s1")).toBeNull();
  });

  it("markSeen schreibt den Stand und geht nie zurück", () => {
    const store = fakeStorage();
    markSeen("local:s1", 10);
    expect(getSeen("local:s1")).toBe(10);
    markSeen("local:s1", 7);
    expect(getSeen("local:s1")).toBe(10);
    markSeen("peer:s1", 3);
    expect(getSeen("peer:s1")).toBe(3);
    expect(getSeen("local:s2")).toBeNull();
    expect(JSON.parse(store.get("ancientvoid.seen") ?? "{}")).toEqual({ "local:s1": 10, "peer:s1": 3 });
  });

  it("behält jüngst gelesene alte Sessions beim Aufräumen", () => {
    fakeStorage();
    for (let i = 0; i < 300; i++) markSeen(`local:s${i}`, 1);
    markSeen("local:s0", 2);
    markSeen("local:neu", 1);
    expect(getSeen("local:s0")).toBe(2);
    expect(getSeen("local:s1")).toBeNull();
  });

  it("behält nur die letzten 300 Sessions", () => {
    fakeStorage();
    for (let i = 0; i < 310; i++) markSeen(`local:s${i}`, i);
    expect(getSeen("local:s0")).toBeNull();
    expect(getSeen("local:s9")).toBeNull();
    expect(getSeen("local:s10")).toBe(10);
    expect(getSeen("local:s309")).toBe(309);
    expect(Object.keys(JSON.parse(localStorage.getItem("ancientvoid.seen") ?? "{}"))).toHaveLength(300);
  });
});
