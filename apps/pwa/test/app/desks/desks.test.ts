import { describe, expect, it } from "vitest";
import { closedDesks, deskFromSearch, deskKey, discardDesk, giveAway, readDesk, reserveDesk, sessionsElsewhere, swapsAfter, takesReturn, workspaceKey } from "../../../src/app/desks/desks.ts";
import { openInFocusedTile, openInNewTile, parseWorkspace, serializeWorkspace, setLayout, visibleTiles, type TileRef, type Workspace } from "../../../src/app/workspace/tiles.ts";

const tile = (sessionId: string, tab?: "diff"): TileRef => ({ sessionId, ...(tab ? { content: { kind: "session", tab } } : {}) });
const ws = (layout: Workspace["layout"], ids: (string | null)[], focus = 0): Workspace => ({ layout, slots: [0, 1, 2, 3].map((i) => (ids[i] ? tile(ids[i]!) : null)), focus, layoutFixed: true });
const shown = (w: Workspace) => visibleTiles(w).map((t) => t?.sessionId ?? null);

function memory(init: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(init));
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k), clear: () => map.clear() };
}

describe("Bildschirme: Nummer und Ablage (EPIC-P128 T128.16)", () => {
  it("die Adresse nennt die Nummer, alles Ungültige ist Bildschirm 1", () => {
    for (const [search, n] of [["", 1], ["?desk=2", 2], ["?desk=99", 99], ["?desk=1", 1], ["?desk=0", 1], ["?desk=100", 1], ["?desk=2.5", 1], ["?desk=-3", 1], ["?desk=../x", 1]] as const) expect(deskFromSearch(search), search).toBe(n);
  });

  it("der bisherige Stand ist Bildschirm 1, ohne Umzug", () => {
    expect(workspaceKey(1)).toBe("ancientvoid.workspace");
    expect(workspaceKey(3)).toBe("ancientvoid.workspace.3");
    expect(deskKey("ancientvoid.listCollapsed", 2)).toBe("ancientvoid.listCollapsed.2");
    const store = memory({ "ancientvoid.workspace": serializeWorkspace(ws("2v", ["a", "b"])) });
    expect(shown(readDesk(store, 1))).toEqual(["a", "b"]);
  });

  it("ein neuer Bildschirm übernimmt das Layout und beginnt mit freien Fenstern", () => {
    const store = memory();
    expect(reserveDesk(store, { ...ws("1+2", ["a", "b", "c"]), sizes: { col: 0.7 }, layoutFixed: false }, [], 0)).toBe(2);
    expect(readDesk(store, 2)).toMatchObject({ layout: "1+2", sizes: { col: 0.7 }, layoutFixed: false, slots: [null, null, null, null] });
  });

  it("zwei Fenster bekommen nie dieselbe Nummer, freie Nummern kommen wieder dran", () => {
    const store = memory();
    const from = ws("1", []);
    expect(reserveDesk(store, from, [], 0)).toBe(2);
    expect(reserveDesk(store, from, [], 1_000)).toBe(3);
    // Nie geöffnet und leer: nach der Frist frei. Offen: belegt, auch wenn leer.
    expect(reserveDesk(store, from, [], 60_000)).toBe(2);
    expect(reserveDesk(store, from, [2, 3], 200_000)).toBe(4);
    // Geschlossen, aber mit Inhalt: bleibt belegt.
    store.setItem(workspaceKey(2), serializeWorkspace(ws("1", ["a"])));
    expect(reserveDesk(store, from, [3], 400_000)).toBe(4);
  });

  it("angeboten werden nur geschlossene Bildschirme mit Inhalt; Verwerfen räumt alles ab", () => {
    const store = memory({ [workspaceKey(1)]: serializeWorkspace(ws("1", ["a"])), [workspaceKey(2)]: serializeWorkspace(ws("1", ["b"])), [workspaceKey(3)]: serializeWorkspace(ws("2v", [])), [workspaceKey(4)]: serializeWorkspace(ws("1", ["c"])), "ancientvoid.workspace.x": "{}", "ancientvoid.listCollapsed.4": "1" });
    expect(closedDesks(store, [1, 2])).toEqual([4]);
    discardDesk(store, 4);
    discardDesk(store, 1);
    expect(closedDesks(store, [1, 2])).toEqual([]);
    expect(store.getItem("ancientvoid.listCollapsed.4")).toBeNull();
    expect(shown(readDesk(store, 1))).toEqual(["a"]);
  });
});

describe("Bildschirme: Sessions tauschen (EPIC-P128 T128.18, AC-P128-15)", () => {
  /** Zwei Bildschirme, die sich wie in der App abstimmen: Änderung hier, Nachricht, Änderung dort, bis Ruhe ist. */
  function pair(one: Workspace, two: Workspace, deliver = true) {
    const state: Record<number, Workspace> = { 1: one, 2: two };
    const change = (self: 1 | 2, next: Workspace, depth = 0) => {
      expect(depth, "der Tausch kommt zur Ruhe").toBeLessThan(4);
      const before = state[self]!;
      state[self] = next;
      const store = memory({ [workspaceKey(1)]: serializeWorkspace(state[1]!), [workspaceKey(2)]: serializeWorkspace(state[2]!) });
      if (!deliver) return;
      for (const swap of swapsAfter(before, next, sessionsElsewhere(store, [1, 2], self))) {
        const to = swap.to as 1 | 2;
        const answer = giveAway(state[to]!, swap.want, swap.give);
        if (answer !== state[to]) change(to, answer, depth + 1);
      }
    };
    return { state, change };
  }
  const all = (state: Record<number, Workspace>) => [...shown(state[1]!), ...shown(state[2]!)].filter(Boolean).sort();

  it("Wählen tauscht beide Fenster, der Reiter bleibt", () => {
    const p = pair(ws("2v", ["a", "b"], 1), { ...ws("2v", ["c", null]), slots: [tile("c", "diff"), null, null, null] });
    p.change(1, openInFocusedTile(p.state[1]!, tile("c", "diff")));
    expect(shown(p.state[1]!)).toEqual(["a", "c"]);
    expect(shown(p.state[2]!)).toEqual(["b", null]);
    expect(p.state[1]!.slots[1]!.content).toEqual({ kind: "session", tab: "diff" });
  });

  it("in ein leeres Fenster geholt, bleibt drüben ein leeres zurück", () => {
    const p = pair(ws("2v", ["a", null], 1), ws("2v", ["b", "c"]));
    p.change(1, openInFocusedTile(p.state[1]!, tile("c")));
    expect(shown(p.state[1]!)).toEqual(["a", "c"]);
    expect(shown(p.state[2]!)).toEqual(["b", null]);
  });

  it("Verschieben: der Zielbildschirm holt die Session, ein belegtes Fenster gibt seinen Inhalt zurück", () => {
    const p = pair(ws("1", ["a"]), ws("1", ["b"]));
    p.change(2, openInNewTile(p.state[2]!, tile("a")));
    expect([shown(p.state[1]!), shown(p.state[2]!)]).toEqual([["b"], ["a"]]);
    const q = pair(ws("1", ["a"]), ws("2v", ["b", null]));
    q.change(2, openInNewTile(q.state[2]!, tile("a")));
    expect([shown(q.state[1]!), shown(q.state[2]!)]).toEqual([[null], ["b", "a"]]);
  });

  it("antwortet der andere nicht, ist die Session hier und nichts verloren", () => {
    const p = pair(ws("1", ["a"]), ws("1", ["b"]), false);
    p.change(1, openInFocusedTile(p.state[1]!, tile("b")));
    expect(shown(p.state[1]!)).toEqual(["b"]);
    expect(shown(p.state[2]!)).toEqual(["b"]);
  });

  it("jede Reihe von Wechseln lässt jede Session genau einmal stehen", () => {
    const p = pair(ws("2x2", ["a", "b", "c", "d"]), ws("2x2", ["e", "f", "g", "h"]));
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 300; i++) {
      const self = (rnd(2) + 1) as 1 | 2;
      p.change(self, openInFocusedTile({ ...p.state[self]!, focus: rnd(4) }, tile("abcdefgh"[rnd(8)]!)));
      expect(all(p.state)).toEqual([..."abcdefgh"]);
    }
  });

  it("ein größeres Layout, ein Neuladen und fremde Wünsche nehmen niemandem etwas weg", () => {
    const hidden = ws("1", ["a", "b"]);
    const elsewhere = new Map([[":b", 2]]);
    expect(swapsAfter(hidden, setLayout(hidden, "2v"), elsewhere)).toEqual([]);
    expect(swapsAfter(hidden, hidden, elsewhere)).toEqual([]);
    expect(giveAway(hidden, { sessionId: "weg" }, tile("x"))).toBe(hidden);
    expect(giveAway(hidden, { sessionId: "a", hostId: "h2" }, tile("x"))).toBe(hidden);
    // Das Gegenstück steht dort schon: nicht noch einmal.
    expect(shown(giveAway(ws("2v", ["a", "b"]), { sessionId: "a" }, tile("b")))).toEqual([null, "b"]);
  });

  it("Werkzeugseiten und Kacheln ohne Session bleiben, wo sie sind", () => {
    const page = parseWorkspace(JSON.stringify({ layout: "1", slots: [{ sessionId: "", content: { kind: "page", page: "vault" } }], focus: 0 }));
    expect(sessionsElsewhere(memory({ [workspaceKey(2)]: serializeWorkspace(page) }), [2], 1).size).toBe(0);
    expect(swapsAfter(page, openInFocusedTile(page, tile("a")), new Map([[":a", 2]]))).toEqual([{ to: 2, want: { sessionId: "a" }, give: null }]);
  });
});

it("„In die App zurück“ landet auf genau einem Bildschirm", () => {
  const who = (detachedOn: number | null, live: number[]) => live.filter((self) => takesReturn(self, detachedOn === self, live.filter((n) => n !== self).map((desk) => ({ desk, detached: detachedOn === desk }))));
  expect(who(2, [1, 2, 3])).toEqual([2]);
  expect(who(null, [1, 2, 3])).toEqual([1]);
  expect(who(1, [2, 3])).toEqual([2]);
});
