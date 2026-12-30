import { describe, expect, it } from "vitest";
import { effortChoice } from "../../../src/features/chat/domain/denkaufwand.ts";

const katalog = [
  { id: "claude-opus-5-6", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { id: "qwen3.8", efforts: ["none", "low", "medium", "xhigh"], defaultEffort: "xhigh" },
  { id: "deepseek-1017" },
];

const levels = (model: string | null, chosen: string | null) => effortChoice(katalog, model, chosen).levels;

describe("Denkaufwand in der Chat-Fläche", () => {
  it("zeigt die Stufen des laufenden Modells", () => {
    expect(levels("qwen3.8", null)).toEqual(["none", "low", "medium", "xhigh"]);
  });

  it("zeigt keine Auswahl, wenn das Modell nichts meldet — eine Stufe ohne Wirkung wäre eine Täuschung", () => {
    expect(levels("deepseek-1017", null)).toEqual([]);
    expect(effortChoice([], null, null).levels).toEqual([]);
  });

  it("behält eine gewählte Stufe, die der Katalog nicht mehr nennt — sie ist ja gesetzt", () => {
    expect(levels("qwen3.8", "maximal")).toEqual(["none", "low", "medium", "xhigh", "maximal"]);
  });

  it("fasst zusammen, wenn kein Modell gesetzt ist: alle Stufen des Adapters, ohne Duplikate", () => {
    expect(levels(null, null)).toEqual(["low", "medium", "high", "xhigh", "max", "none"]);
  });

  it("nennt die Wahl des Gesprächs und den Standard des Modells getrennt", () => {
    expect(effortChoice(katalog, "qwen3.8", null)).toMatchObject({ current: null, standard: "xhigh" });
    expect(effortChoice(katalog, "qwen3.8", "low")).toMatchObject({ current: "low", standard: "xhigh" });
    expect(effortChoice(katalog, "deepseek-1017", null)).toMatchObject({ levels: [], standard: null });
  });
});
