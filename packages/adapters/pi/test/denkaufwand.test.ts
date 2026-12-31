import { describe, expect, it } from "vitest";
import { parseModelTable } from "@ancientvoid/models";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modellOptionen, stufenAusAntwort, stufenAusModelldatei, stufenFuerModell, vorgabeVonPi } from "../src/stufen.ts";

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
  });

  it("„Standard“ nennt die Stufe, mit der pi ohne Wahl wirklich startet, auf das Modell gerückt", () => {
    const modelle = [{ id: "a/klein", thinking: true }, { id: "a/gross", thinking: true }];
    const karte = new Map([["a/klein", ["off", "low", "high"]], ["a/gross", ["off", "low", "medium", "xhigh"]]]);
    expect(modellOptionen(modelle, karte, () => "xhigh").map((m) => m.defaultEffort)).toEqual(["high", "xhigh"]);
    expect(modellOptionen(modelle, karte).map((m) => m.defaultEffort)).toEqual(["high", "medium"]);
  });

  it("eine Antwort ohne Liste nennt nichts", () => {
    expect(stufenAusAntwort({ levels: ["off", "high", 7, null] })).toEqual(["off", "high"]);
    expect(stufenAusAntwort(undefined)).toEqual([]);
    expect(stufenAusAntwort({})).toEqual([]);
  });
});

describe("Stufen aus pis eigener Modelldatei (sim/P0082)", () => {
  const datei = (inhalt: string) => {
    const pfad = join(mkdtempSync(join(tmpdir(), "pi-modelle-")), "models.json");
    writeFileSync(pfad, inhalt);
    return pfad;
  };

  it("nennt genau, was pi annimmt: null streicht eine Stufe, xhigh und max nur mit Zuordnung", () => {
    const karte = stufenAusModelldatei(datei(JSON.stringify({ providers: {
      paiton: { models: [{ id: "q4pide", reasoning: true, thinkingLevelMap: { off: "off", minimal: null, low: "low", medium: null, high: "high", xhigh: "xhigh", max: null } }] },
      strata: { models: [{ id: "ohne-karte", reasoning: true }, { id: "denkt-nicht", reasoning: false }] },
    } })));
    expect(karte.get("paiton/q4pide")).toEqual(["off", "low", "high", "xhigh"]);
    expect(karte.get("strata/ohne-karte")).toEqual(["off", "minimal", "low", "medium", "high"]);
    expect(karte.has("strata/denkt-nicht")).toBe(false);
    const [modell] = modellOptionen([{ id: "paiton/q4pide", thinking: true }], karte);
    expect(modell).toEqual({ id: "paiton/q4pide", efforts: ["off", "low", "high", "xhigh"], defaultEffort: "high" });
  });

  it("fehlt die Datei oder ist sie kaputt, bleibt es bei der Grundmenge", () => {
    expect(stufenAusModelldatei("/gibt/es/nicht/models.json").size).toBe(0);
    for (const kaputt of ["{", "null", "[]", JSON.stringify({ providers: { a: { models: "x" }, b: null } })]) expect(stufenAusModelldatei(datei(kaputt)).size, kaputt).toBe(0);
  });
});

describe("pis Vorgabe aus settings.json", () => {
  const ordner = (inhalt?: string) => {
    const pfad = mkdtempSync(join(tmpdir(), "pi-vorgabe-"));
    if (inhalt !== undefined) writeFileSync(join(pfad, "settings.json"), inhalt);
    return pfad;
  };
  it("je Modell vor allgemein, sonst pis Hausstandard medium", () => {
    const vorgabe = vorgabeVonPi(ordner(JSON.stringify({ defaultThinkingLevel: "xhigh", modelThinkingLevels: { "a/b": "low" } })));
    expect(vorgabe("a/b")).toBe("low");
    expect(vorgabe("a/c")).toBe("xhigh");
    expect(vorgabe(undefined)).toBe("xhigh");
    for (const inhalt of [undefined, "{", "null", "[]", JSON.stringify({ defaultThinkingLevel: 7 })]) expect(vorgabeVonPi(ordner(inhalt))("a/b"), String(inhalt)).toBe("medium");
  });
});
