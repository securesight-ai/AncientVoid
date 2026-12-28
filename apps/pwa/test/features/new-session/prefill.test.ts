// Tier A. Prefill des Neusitzungsformulars: die Suche merkt das Projekt, der
// Zugangshinweis additionally den Anleitungsauftrag — beides liest das
// Formular beim Mount. Ohne prefill.ts ist diese Datei rot.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNewSessionDrafts, preselectHarness, preselectProject, preselectPrompt } from "../../../src/features/new-session/infrastructure/prefill.ts";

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

it("übernimmt den Harness einmalig und übersteht gesperrten oder defekten Tab-Speicher", () => {
  const store = fakeStorage();
  const drafts = createNewSessionDrafts();
  drafts.writeLast({ adapter: "pi" });
  vi.stubGlobal("sessionStorage", undefined);
  expect(drafts.readLast().adapter).toBe("pi");
  vi.stubGlobal("sessionStorage", localStorage);
  preselectHarness("maki", "lokal/klein", "");
  expect(drafts.readLast()).toMatchObject({ adapter: "maki", pick: { model: "lokal/klein" } });
  expect(drafts.readLast().adapter).toBe("pi");
  store.set("ancientvoid.newSession.pick", "{");
  expect(drafts.readLast().adapter).toBe("pi");
});

it("öffnet und beendet das Formular auch ohne verfügbaren Browserspeicher", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("full"); },
    removeItem: () => { throw new Error("blocked"); },
  });
  const drafts = createNewSessionDrafts();
  expect(drafts.readPrompt()).toBe("");
  expect(() => drafts.writePrompt("lang")).not.toThrow();
  expect(() => drafts.writePrompt("")).not.toThrow();
  expect(() => drafts.writeLast({ adapter: "pi" })).not.toThrow();
});
