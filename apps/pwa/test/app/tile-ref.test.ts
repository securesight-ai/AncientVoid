import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSessionRef, tileRefOf } from "../../src/app/tile-ref.ts";
import { setSelfHostId } from "../../src/shared/session/host.ts";

/** Der Sitzungsfilter ist geräte-lokal (localStorage); `ancientvoid.filter` entscheidet den Start-Reiter. */
function storage(filter?: string) {
  const store = new Map<string, string>(filter ? [["ancientvoid.filter", filter]] : []);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

beforeEach(() => {
  setSelfHostId(null);
  storage();
});
afterEach(() => vi.unstubAllGlobals());

describe("defaultSessionRef (Kachel-Referenz einer Sitzung)", () => {
  it("eine Kachel mit Inhalt bleibt, wie sie ist — dieselbe Referenz", () => {
    const ref = { sessionId: "s1", content: { kind: "session" as const, tab: "diff" as const } };
    expect(defaultSessionRef(ref)).toBe(ref);
  });

  it("ohne gespeicherten Filter beginnt der kompakte Chat", () => {
    expect(defaultSessionRef({ sessionId: "s1" })).toEqual({ sessionId: "s1", content: { kind: "session", tab: "chat" } });
  });

  it("Sitzungsfilter „lesen“ öffnet den Chat statt des Verlaufs", () => {
    storage("lesen");
    expect(defaultSessionRef({ sessionId: "s1" }).content).toEqual({ kind: "session", tab: "chat" });
  });

  it("„debuggen“ ist kein Lese-Modus — Verlauf", () => {
    storage("debuggen");
    expect(defaultSessionRef({ sessionId: "s1" }).content).toEqual({ kind: "session", tab: "verlauf" });
  });

  it("Session-Id und Host überleben das Ergänzen", () => {
    expect(defaultSessionRef({ sessionId: "s1", hostId: "h2" })).toEqual({ sessionId: "s1", hostId: "h2", content: { kind: "session", tab: "chat" } });
  });
});

describe("tileRefOf (EPIC-P6: Host-Id dieses Hubs)", () => {
  it("Sitzung eines anderen Hubs der Flotte trägt den Host", () => {
    setSelfHostId("h1");
    expect(tileRefOf({ id: "s1", hostId: "h2" })).toEqual({ sessionId: "s1", hostId: "h2", content: { kind: "session", tab: "chat" } });
  });

  it("Sitzung dieses Hubs bleibt die kurze Adresse ohne Host", () => {
    setSelfHostId("h1");
    expect(tileRefOf({ id: "s1", hostId: "h1" })).toEqual({ sessionId: "s1", content: { kind: "session", tab: "chat" } });
    expect(tileRefOf({ id: "s1" })).toEqual({ sessionId: "s1", content: { kind: "session", tab: "chat" } });
  });

  it("solange die Host-Id noch nicht bekannt ist, gilt jeder Host als entfernt", () => {
    expect(tileRefOf({ id: "s1", hostId: "h1" })).toEqual({ sessionId: "s1", hostId: "h1", content: { kind: "session", tab: "chat" } });
  });
});
