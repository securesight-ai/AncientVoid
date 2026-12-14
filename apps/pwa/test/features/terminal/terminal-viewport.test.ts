import { describe, expect, it } from "vitest";
import { KEYBOARD_INSET_MIN_PX, keyboardInset } from "../../../src/features/terminal/domain/terminal-viewport.ts";

const frame = (over: Partial<{ layoutHeight: number; visualHeight: number; visualTop: number; scale: number }>) => ({
  layoutHeight: 800,
  visualHeight: 800,
  visualTop: 0,
  scale: 1,
  ...over,
});

/** ADR-0087 Nachtrag 2026-11-28: Die Bildschirmtastatur darf die
 * Tastenleiste nicht überdecken. Wo das Layout nicht mitschrumpft
 * (iOS, ältere Browser), misst der visualViewport-Fallback den
 * abgedeckten Streifen; mit interactive-widget=resizes-content
 * (Chrome/PWA) schrumpft das Layout und der Streifen ist 0. */
describe("keyboardInset", () => {
  it("ohne Tastatur: 0 (Layout == sichtbarer Bereich)", () => {
    expect(keyboardInset(frame({}))).toBe(0);
  });

  it("Tastatur verdeckt den unteren Streifen: genau dieser Streifen", () => {
    expect(keyboardInset(frame({ visualHeight: 480 }))).toBe(320);
    expect(keyboardInset(frame({ visualHeight: 300, visualTop: 20 }))).toBe(480);
  });

  it("mit interactive-widget=resizes-content schrumpft das Layout mit: 0", () => {
    // Chrome/PWA: Layout-Viewport und sichtbarer Bereich schrumpfen gemeinsam.
    expect(keyboardInset(frame({ layoutHeight: 480, visualHeight: 480 }))).toBe(0);
  });

  it("Adressleisten-/Rahmen-Änderungen (Dutzend Pixel) bleiben unter der Schwelle", () => {
    expect(keyboardInset(frame({ visualHeight: 800 - KEYBOARD_INSET_MIN_PX + 1 }))).toBe(0);
    expect(keyboardInset(frame({ visualHeight: 800 - KEYBOARD_INSET_MIN_PX }))).toBe(KEYBOARD_INSET_MIN_PX);
  });

  it("Pinch-Zoom (scale > 1) ist keine Tastatur: 0", () => {
    expect(keyboardInset(frame({ visualHeight: 400, scale: 2 }))).toBe(0);
  });

  it("negativer Messwert (Layout kleiner als Sichtbereich) klemmt auf 0", () => {
    expect(keyboardInset(frame({ layoutHeight: 600, visualHeight: 800 }))).toBe(0);
  });
});
