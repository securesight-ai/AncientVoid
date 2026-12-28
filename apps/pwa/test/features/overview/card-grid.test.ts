import { describe, expect, it } from "vitest";
import { cardTarget, stableOrder } from "../../../src/features/overview/domain/card-grid.ts";
import { matchesSession } from "../../../src/features/overview/domain/match.ts";

describe("stableOrder (AC-P128-2)", () => {
  it("behält die gezeigte Reihenfolge, auch wenn die frische Sortierung eine andere ist", () => {
    expect(stableOrder(["a", "b", "c"], ["c", "a", "b"], new Set(["a", "b", "c"]))).toEqual(["a", "b", "c"]);
  });
  it("hängt neue Karten hinten an und nimmt verschwundene heraus", () => {
    expect(stableOrder(["a", "b"], ["neu", "b"], new Set(["neu", "b"]))).toEqual(["b", "neu"]);
  });
  it("lässt eine Karte stehen, deren Zustand nicht mehr zur gewählten Gruppe passt", () => {
    expect(stableOrder(["a", "b"], ["b"], new Set(["a", "b"]))).toEqual(["a", "b"]);
  });
  it("beginnt ohne Vorgeschichte mit der frischen Sortierung", () => {
    expect(stableOrder([], ["c", "a"], new Set(["a", "c"]))).toEqual(["c", "a"]);
  });
});

describe("cardTarget", () => {
  // Drei Spalten, fünf Karten, zweite Reihe unvollständig.
  const boxes = [{ left: 0, top: 0 }, { left: 100, top: 0 }, { left: 200, top: 0.5 }, { left: 0, top: 90 }, { left: 100, top: 90 }];
  it("geht nach links und rechts der Reihe nach, ohne umzulaufen", () => {
    expect(cardTarget(boxes, 2, "ArrowRight")).toBe(3);
    expect(cardTarget(boxes, 3, "ArrowLeft")).toBe(2);
    expect(cardTarget(boxes, 0, "ArrowLeft")).toBeNull();
    expect(cardTarget(boxes, 4, "ArrowRight")).toBeNull();
  });
  it("geht nach oben und unten in dieselbe oder die nächstgelegene Spalte", () => {
    expect(cardTarget(boxes, 1, "ArrowDown")).toBe(4);
    expect(cardTarget(boxes, 2, "ArrowDown")).toBe(4);
    expect(cardTarget(boxes, 3, "ArrowUp")).toBe(0);
    expect(cardTarget(boxes, 0, "ArrowUp")).toBeNull();
    expect(cardTarget(boxes, 3, "ArrowDown")).toBeNull();
  });
  it("springt mit Pos1 und Ende an die Ränder und ignoriert andere Tasten", () => {
    expect(cardTarget(boxes, 2, "Home")).toBe(0);
    expect(cardTarget(boxes, 2, "End")).toBe(4);
    expect(cardTarget(boxes, 2, "a")).toBeNull();
    expect(cardTarget([], 0, "ArrowDown")).toBeNull();
  });
});

describe("matchesSession findet, was die Karte als Titel zeigt", () => {
  const base = { title: "Alter Titel", project: "/p/alpha", adapter: "codex" };
  it("Fokus, erster Auftrag und offener PR", () => {
    expect(matchesSession({ ...base, focus: { text: "Login umbauen" } }, "login")).toBe(true);
    expect(matchesSession({ ...base, originIntent: "Bitte Export bauen" }, "export")).toBe(true);
    expect(matchesSession({ ...base, pullRequest: { title: "Raster fürs Modal", number: 1887 } }, "raster 1887")).toBe(true);
    expect(matchesSession(base, "login")).toBe(false);
  });
});
