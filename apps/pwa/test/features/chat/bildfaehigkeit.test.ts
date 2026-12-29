import { describe, expect, it } from "vitest";
import { bildAnerlaubt, blindenHinweisZeigen } from "../../../src/features/chat/domain/bildfaehigkeit.ts";

/** Schritt 7: ein Bild wird nur angeboten, wenn die Engine das Modell nicht ausdrücklich blind meldet. */
describe("Bildfähigkeit im Eingabefeld", () => {
  it("ein sehendes Modell behält Bildanhang und Foto", () => {
    expect(bildAnerlaubt("ja")).toBe(true);
    expect(blindenHinweisZeigen("ja", "qwen-seh")).toBe(false);
  });

  it("ungewisse Engine-Meldung verbietet nichts — Raten ist keine Fähigkeit", () => {
    expect(bildAnerlaubt("unbekannt")).toBe(true);
    expect(blindenHinweisZeigen("unbekannt", "qwen-ungewiss")).toBe(false);
  });

  it("ein gemeldet blindes Modell sieht den Hinweis mit Grund und Ausweg", () => {
    expect(bildAnerlaubt("nein")).toBe(false);
    expect(blindenHinweisZeigen("nein", "strata/qwen-blind")).toBe(true);
  });

  it("ohne Modellname kein Hinweis — es fehlt die Grundlage", () => {
    expect(blindenHinweisZeigen("nein", null)).toBe(false);
  });
});
