import { describe, expect, it } from "vitest";
import { isOverviewSortierung, rankProjects } from "../../../src/features/overview/domain/sortierung.ts";

describe("Übersicht: Reihenfolge der Projektkarten (P0079)", () => {
  // rank: 0 = Blockiert … 4 = Still; last: letzte Aktivität in ms.
  const projekte = [
    { name: "fertig-neu", rank: 3, last: 300 },
    { name: "blockiert-alt", rank: 0, last: 100 },
    { name: "laeuft-mittel", rank: 1, last: 200 },
  ];
  const zeige = (sortierung: "geaendert" | "stand") =>
    rankProjects(projekte, sortierung, (p) => p.rank, (p) => p.last).map((p) => p.name);

  it("„Zuletzt geändert“ zieht die jüngste Änderung nach oben, egal welcher Stand", () => {
    expect(zeige("geaendert")).toEqual(["fertig-neu", "laeuft-mittel", "blockiert-alt"]);
  });

  it("„Nach Stand“ hält Entscheidung 2: erst die höchste Gruppe, darin die jüngste Änderung", () => {
    expect(zeige("stand")).toEqual(["blockiert-alt", "laeuft-mittel", "fertig-neu"]);
  });

  it("kennt nur die zwei Werte — ein alter oder fremder Speicherwert fällt auf den Standard zurück", () => {
    expect([isOverviewSortierung("geaendert"), isOverviewSortierung("stand"), isOverviewSortierung("name"), isOverviewSortierung(null)]).toEqual([true, true, false, false]);
  });
});
