import { describe, expect, it } from "vitest";
import { defaultEffortOf, effortsFor } from "../../src/index.ts";

const catalog = [
  { id: "gross", efforts: ["low", "high", "max"], defaultEffort: "high" },
  { id: "klein", efforts: ["low"] },
  { id: "ohne" },
];

describe("effortsFor (ADR-0158, AC-P122-4)", () => {
  it("nennt mit gewähltem Modell nur dessen Stufen", () => {
    expect(effortsFor(catalog, "gross")).toEqual(["low", "high", "max"]);
    expect(effortsFor(catalog, "klein")).toEqual(["low"]);
  });
  it("ein Modell ohne Stufen — oder ein unbekanntes — bietet keine Auswahl", () => {
    expect(effortsFor(catalog, "ohne")).toEqual([]);
    expect(effortsFor(catalog, "fremd")).toEqual([]);
  });
  it("ohne Modellwahl: die Vereinigung des Katalogs, ohne Doppelte", () => {
    expect(effortsFor(catalog, null)).toEqual(["low", "high", "max"]);
    expect(effortsFor([], null)).toEqual([]);
  });
  it("defaultEffortOf liefert den Anbieter-Standard nur zur Anzeige", () => {
    expect(defaultEffortOf(catalog, "gross")).toBe("high");
    expect(defaultEffortOf(catalog, "klein")).toBeUndefined();
  });
});
