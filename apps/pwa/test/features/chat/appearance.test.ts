import { describe, expect, it } from "vitest";
import {
  CHAT_ACCENTS,
  CHAT_FONTS,
  accentChoiceId,
  clampScale,
  scalePercent,
  scaleSteps,
} from "../../../src/features/chat/domain/appearance-options.ts";

describe("chat: Anpassen-Schublade (domain)", () => {
  it("Schriftliste: je Id genau einmal, die Standard-Schrift vorn", () => {
    const ids = CHAT_FONTS.map((font) => font.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("inter");
    expect(CHAT_FONTS.every((font) => font.label.length > 0)).toBe(true);
  });

  it("Akzente: Standard ohne eigene Farbe, die übrigen je Hell und Dunkel", () => {
    expect(CHAT_ACCENTS[0]).toMatchObject({ id: "standard", dark: null, light: null });
    expect(CHAT_ACCENTS.slice(1).every((choice) => typeof choice.dark === "string" && typeof choice.light === "string")).toBe(true);
    expect(accentChoiceId(null, null)).toBe("standard");
    expect(accentChoiceId("#5ec8a0", "#1f7a54")).toBe("gruen");
    expect(accentChoiceId("#123456", "#654321")).toBe("standard");
  });

  it("Größe: 85 bis 130 Prozent in Schritten, Ausreißer werden eingerastet", () => {
    const steps = scaleSteps();
    expect(steps[0]).toBe(0.85);
    expect(steps.at(-1)).toBe(1.3);
    expect(steps.every((step) => Math.abs(step * 20 - Math.round(step * 20)) < 1e-9)).toBe(true);
    expect(scalePercent(1)).toBe(100);
    expect(clampScale(2)).toBe(1.3);
    expect(clampScale(0.1)).toBe(0.85);
    expect(clampScale(1.07)).toBe(1.05);
    expect(clampScale(Number.NaN)).toBe(1);
  });
});
