import { afterEach, describe, expect, it, vi } from "vitest";
import { noteClick, noteUse, parseLearned, readLearned, resetLearned, standOf, suggestions, withClick, withUse, type LearnedStore } from "../../src/app/key-learning.ts";
import { applyShortcutHints, shortcutHintsOn } from "../../src/app/shortcut-hint.ts";

/** EPIC-P128 T128.11, AC-P128-8: der Lernstand mit gestellter Uhr. */
const ID = "command.toggle";
const empty: LearnedStore = { actions: {}, shown: [] };
const MIN = 60_000;
const at = (day: number, ms = 0) => new Date(new Date(2026, 11, day, 9).getTime() + ms);

/** Klickt n-mal im Abstand von einer Minute und nennt die Klicks, bei denen ein Hinweis kam. */
function clicks(store: LearnedStore, n: number, day = 1, gap = 11 * MIN) {
  const hints: number[] = [];
  for (let i = 1; i <= n; i++) {
    const r = withClick(store, ID, at(day, i * gap));
    store = r.store;
    if (r.hint) hints.push(i);
  }
  return { store, hints };
}
const learned = () => withUse(withUse(withUse(empty, ID, at(1)), ID, at(1)), ID, at(2));

function stubStorage(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  return map;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Hinweise kommen nach und nach", () => {
  it("neu: beim 1., 4., 10. und danach jedem 25. Klick", () => {
    expect(clicks(empty, 50).hints).toEqual([1, 4, 10, 25, 50]);
  });

  it("nach einer Nutzung beginnt die Staffel von vorn, aber ohne die 25er", () => {
    const { hints } = clicks(withUse(clicks(empty, 2).store, ID, at(2)), 30, 3);
    expect(hints).toEqual([1, 4, 10]);
  });

  it("höchstens einer in 30 Sekunden; der aufgehaltene kommt beim nächsten Klick", () => {
    const first = withClick(empty, "files.toggle", at(1));
    const held = withClick(first.store, ID, at(1, 5_000));
    expect([first.hint, held.hint]).toEqual([true, false]);
    expect(withClick(held.store, ID, at(1, 31_000)).hint).toBe(true);
  });

  it("höchstens sechs in einer Stunde", () => {
    let store = empty;
    const ids = ["sessions.open", "approvals.next", "composer.focus", "view.new", "view.terminal", "view.vault", "list.toggle"];
    const hints = ids.map((id, i) => {
      const r = withClick(store, id, at(1, i * MIN));
      store = r.store;
      return r.hint;
    });
    expect(hints).toEqual([true, true, true, true, true, true, false]);
    expect(withClick(store, "list.toggle", at(1, 61 * MIN)).hint).toBe(true);
  });

  it("beim Tippen oder Diktieren wartet der Hinweis, er geht nicht verloren", () => {
    const quiet = withClick(empty, ID, at(1), true);
    expect(quiet.hint).toBe(false);
    expect(withClick(quiet.store, ID, at(1, 1_000)).hint).toBe(true);
  });

  it("eine zurückgestellte Uhr sperrt die Hinweise nicht", () => {
    const r = withClick(empty, "files.toggle", at(20));
    expect(withClick(r.store, ID, at(1)).hint).toBe(true);
  });
});

describe("Gelernt und vergessen (AC-P128-8)", () => {
  it("sitzt erst nach drei Nutzungen an zwei Tagen", () => {
    const oneDay = [1, 2, 3, 4].reduce((s, i) => withUse(s, ID, at(1, i)), empty);
    expect(standOf(oneDay.actions[ID])).toBe("übt");
    expect(standOf(withUse(oneDay, ID, at(2)).actions[ID])).toBe("sitzt");
    expect(standOf(undefined)).toBe("neu");
  });

  it("saß und dann dreimal geklickt: genau ein Hinweis, danach übt die Aktion wieder", () => {
    const { store, hints } = clicks(learned(), 3, 5);
    expect(hints).toEqual([3]);
    expect(standOf(store.actions[ID])).toBe("übt");
  });

  it("eine Nutzung dazwischen setzt die Klicks zurück", () => {
    const two = clicks(learned(), 2, 5).store;
    expect(clicks(withUse(two, ID, at(6)), 2, 7).hints).toEqual([]);
  });

  it("zählt über ein Neuladen hinweg", () => {
    const two = clicks(learned(), 2, 5).store;
    expect(clicks(parseLearned(JSON.stringify(two)), 1, 6).hints).toEqual([1]);
  });
});

describe("Speicher", () => {
  it("liest Kaputtes als leer und wirft Fremdes weg", () => {
    for (const raw of [null, "", "{", "[]", "7", '{"actions":5}']) expect(parseLearned(raw).actions).toEqual({});
    const store = parseLearned(JSON.stringify({ actions: { fremd: { uses: 3 }, [ID]: { uses: -2, days: "x", day: "gestern", clicks: 1e9 } }, shown: ["a", 1, 2, 3, 4, 5, 6, 7] }));
    expect(Object.keys(store.actions)).toEqual([ID]);
    expect(store.actions[ID]).toMatchObject({ uses: 0, days: 0, day: "", clicks: 9_999, due: false });
    expect(store.shown).toHaveLength(6);
  });

  it("schreibt je Gerät, Fenster 1 bis 4 zählen als eine Fertigkeit, Zurücksetzen leert", () => {
    vi.useFakeTimers({ now: at(1) });
    stubStorage();
    noteUse("workspace.tile-3");
    noteUse("workspace.tile-2");
    noteUse("command.close");
    expect(readLearned().actions).toMatchObject({ "workspace.tile-1": { uses: 2 } });
    expect(Object.keys(readLearned().actions)).toHaveLength(1);
    expect(noteClick(ID, false)).toBe(true);
    expect(noteClick("ohne-kürzel", false)).toBe(false);
    resetLearned();
    expect(readLearned().actions).toEqual({});
  });

  it("ein voller Speicher stört nicht", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("voll"); } });
    expect(() => noteUse(ID)).not.toThrow();
  });

  it("frisch an, ein altes „aus“ bleibt aus", () => {
    stubStorage();
    expect(shortcutHintsOn()).toBe(true);
    const map = stubStorage({ "ancientvoid.shortcutHints": "0" });
    expect(shortcutHintsOn()).toBe(false);
    applyShortcutHints(true);
    expect(map.size).toBe(0);
  });
});

describe("Vorschläge im Übungsblatt", () => {
  it("oft Geklicktes zuerst, Gelerntes nie", () => {
    let store = learned();
    store = withClick(withClick(store, "files.toggle", at(3)).store, "files.toggle", at(3)).store;
    store = withClick(store, "view.home", at(3)).store;
    expect(suggestions(store)).toEqual(["files.toggle", "view.home", "sessions.open"]);
    expect(suggestions(store, 99)).not.toContain(ID);
  });
});
