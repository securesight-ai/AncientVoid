import { describe, expect, it } from "vitest";
import { angebot } from "../../../src/features/chat/domain/denkaufwand.ts";

const katalog = [
  { id: "claude-opus-5-6", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { id: "qwen3.8", efforts: ["none", "low", "medium", "xhigh"] },
  { id: "deepseek-1017" },
];

describe("Denkaufwand in der Chat-Fläche", () => {
  it("zeigt die Stufen des laufenden Modells", () => {
    expect(angebot(katalog, "qwen3.8", null)).toEqual(["none", "low", "medium", "xhigh"]);
  });

  it("zeigt keine Auswahl, wenn das Modell nichts meldet — eine Stufe ohne Wirkung wäre eine Täuschung", () => {
    expect(angebot(katalog, "deepseek-1017", null)).toEqual([]);
    expect(angebot([], null, null)).toEqual([]);
  });

  it("behält eine gewählte Stufe, die der Katalog nicht mehr nennt — sie ist ja gesetzt", () => {
    expect(angebot(katalog, "qwen3.8", "maximal")).toEqual(["none", "low", "medium", "xhigh", "maximal"]);
  });

  it("fasst zusammen, wenn kein Modell gesetzt ist: alle Stufen des Adapters, ohne Duplikate", () => {
    expect(angebot(katalog, null, null)).toEqual(["low", "medium", "high", "xhigh", "max", "none"]);
  });
});
