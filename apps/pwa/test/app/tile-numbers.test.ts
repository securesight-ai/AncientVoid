import { describe, expect, it } from "vitest";
import { tileNumbers } from "../../src/app/tile-numbers.ts";
import { emptyWorkspace, type TileRef, type Workspace } from "../../src/app/workspace/tiles.ts";

/** Raster mit genau diesen (bis zu) ersten Slots; der Rest bleibt leer. */
function grid(layout: Workspace["layout"], slots: (TileRef | null)[]): Workspace {
  return { ...emptyWorkspace(), layout, slots: [...slots, ...Array.from({ length: Math.max(0, 4 - slots.length) }, () => null)] };
}

describe("tileNumbers (EPIC-P86 T86.7: Kachel-Nummern für die Übersichtskarten)", () => {
  it("leeres Raster — keine Nummer", () => {
    expect([...tileNumbers(emptyWorkspace())]).toEqual([]);
  });

  it("nummeriert die sichtbaren Kacheln ab 1, im Schlüssel Host:Session", () => {
    const nos = tileNumbers(grid("2v", [{ sessionId: "a", hostId: "h2" }, { sessionId: "b" }]));
    expect([...nos]).toEqual([
      ["h2:a", 1],
      [":b", 2],
    ]);
  });

  it("eine leere Kachel nimmt Platz weg — die Nummer ist die Position, nicht der Zähler", () => {
    expect([...tileNumbers(grid("2x2", [null, { sessionId: "b" }, null, { sessionId: "d" }]))]).toEqual([
      [":b", 2],
      [":d", 4],
    ]);
  });

  it("dieselbe Sitzung in zwei Kacheln: die erste gewinnt", () => {
    // Kachel 3 zeigt dieselbe Sitzung wie Kachel 1 — die Nummer bleibt die der ersten.
    expect([...tileNumbers(grid("2x2", [{ sessionId: "a" }, { sessionId: "b" }, { sessionId: "a" }]))]).toEqual([
      [":a", 1],
      [":b", 2],
    ]);
  });

  it("dieselbe Session-Id auf zwei Hosts sind zwei Karten", () => {
    expect([...tileNumbers(grid("2v", [{ sessionId: "a", hostId: "h2" }, { sessionId: "a", hostId: "h3" }]))]).toEqual([
      ["h2:a", 1],
      ["h3:a", 2],
    ]);
  });

  it("durch ein kleineres Layout verdeckte Slots bekommen keine Nummer", () => {
    const nos = tileNumbers(grid("2v", [{ sessionId: "a" }, { sessionId: "b" }, { sessionId: "c" }, { sessionId: "d" }]));
    expect([...nos]).toEqual([
      [":a", 1],
      [":b", 2],
    ]);
  });

  it("im gewachsenen Raster zählen alle Kacheln, auch die fünfte", () => {
    const grown: Workspace = { ...emptyWorkspace(), layout: "2x2", layoutFixed: false, slots: [{ sessionId: "a" }, { sessionId: "b" }, { sessionId: "c" }, { sessionId: "d" }, { sessionId: "e" }] };
    expect(tileNumbers(grown).get(":e")).toBe(5);
  });
});
