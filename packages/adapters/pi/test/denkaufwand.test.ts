import { describe, expect, it } from "vitest";
import { parseModelTable } from "@ancientvoid/models";
import { hausstufeFuer, modellOptionen, stufenAusAntwort, stufenFuerModell } from "../src/stufen.ts";

/** Die Tabelle, die `pi --list-models` auf diesem Rechner wirft (29.12.2026) — Spalten wie gemeldet. */
const TABELLE = [
  "provider     model                     context  max-out  thinking  images",
  "abyss        deepseek-v4.1-flash-1017  262.1K   16.4K    no        yes",
  "abyss        deepseek-v4.1-flash-1214  262.1K   49.2K    yes       yes",
  "nemochonk    nemochonk-nano-95b-q4km   262.1K   32.8K    yes       no",
  "",
].join("\n");

describe("pi meldet Denkaufwand und Bildfähigkeit je Modell", () => {
  it("bietet die pi-Stufen nur Modellen mit Denken — und nennt den Hausstandard", async () => {
    const modelle = modellOptionen(parseModelTable(TABELLE));
    const nachId = new Map(modelle.map((m) => [m.id, m]));
    const ohneDenken = nachId.get("abyss/deepseek-v4.1-flash-1017");
    expect(ohneDenken?.images).toBe(true);
    expect(ohneDenken).not.toHaveProperty("efforts");
    expect(nachId.get("abyss/deepseek-v4.1-flash-1214")).toMatchObject({
      efforts: ["off", "minimal", "low", "medium", "high"],
      defaultEffort: "medium",
      images: true,
    });
    expect(nachId.get("nemochonk/nemochonk-nano-95b-q4km")).toMatchObject({ images: false });
  });

  it("lässt die Bildfähigkeit weg, wenn die Liste sie nicht nennt — nichts geraten", async () => {
    const modelle = modellOptionen(parseModelTable("provider  model  context  max-out\nstrata    qwen3  262.1K   32.8K\n"));
    expect(modelle[0]).not.toHaveProperty("images");
    expect(modelle[0]).not.toHaveProperty("efforts");
  });
});

describe("Stufen-Regeln aus pi (dist/cli.js, 29.12.2026)", () => {
  it("ein Modell ohne Denken bietet nichts an, eines mit Denken die Grundstufen", () => {
    expect(stufenFuerModell({})).toEqual([]);
    expect(stufenFuerModell({ thinking: false })).toEqual([]);
    expect(stufenFuerModell({ thinking: true })).toEqual(["off", "minimal", "low", "medium", "high"]);
    expect(hausstufeFuer(stufenFuerModell({ thinking: true }))).toBe("medium");
  });

  it("hat ein Modell den Hausstandard nicht, ist es die schwächste Stufe; eine leere Antwort nennt nichts", () => {
    expect(hausstufeFuer(["off", "minimal"])).toBe("off");
    expect(hausstufeFuer([])).toBeNull();
    expect(stufenAusAntwort({ levels: ["off", "high", 7, null] })).toEqual(["off", "high"]);
    expect(stufenAusAntwort(undefined)).toEqual([]);
    expect(stufenAusAntwort({})).toEqual([]);
  });
});
