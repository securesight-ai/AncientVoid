// Tier A. Prefill des Neusitzungsformulars: die Suche merkt das Projekt, der
// Zugangshinweis additionally den Anleitungsauftrag — beides liest das
// Formular beim Mount. Ohne prefill.ts ist diese Datei rot.
import { afterEach, describe, expect, it, vi } from "vitest";
import { preselectProject, preselectPrompt } from "../../../src/features/new-session/infrastructure/prefill.ts";

function fakeStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe("prefill (Neusitzungsformular)", () => {
  it("preselectPrompt schreibt den Auftrag; preselectProject mischt sich in die Merkung", () => {
    const store = fakeStorage();
    store.set("ancientvoid.newSession.last", JSON.stringify({ host: null, adapter: "pi", project: "/alt", loop: null }));
    preselectPrompt("Ein Zugang fehlt — Anleitung erbeten.");
    preselectProject("/neu");
    expect(store.get("ancientvoid.newSession.prompt")).toBe("Ein Zugang fehlt — Anleitung erbeten.");
    expect(JSON.parse(store.get("ancientvoid.newSession.last")!)).toEqual({ host: null, adapter: "pi", project: "/neu", loop: null });
  });

  it("ist Best-Effort: blockierter Speicher wirft nicht", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    });
    expect(() => preselectPrompt("x")).not.toThrow();
    expect(() => preselectProject("/p")).not.toThrow();
  });
});
