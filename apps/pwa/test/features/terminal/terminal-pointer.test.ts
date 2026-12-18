import { describe, expect, it, vi } from "vitest";
import {
  LONG_PRESS_MS,
  TOUCH_SLOP_PX,
  createLongPress,
  effectiveZoom,
  needsZoomFix,
  runKeepingFocus,
  toLayoutPoint,
} from "../../../src/features/terminal/presentation/terminal-pointer.ts";

/** BUG-0330: xterm teilt visuelle Pixel durch Layout-Zellmaße — unter html { zoom } daneben. */
describe("effectiveZoom / toLayoutPoint", () => {
  it("misst den Zoom aus sichtbarer und Layout-Breite (Handy-Messung 01.12.2026: 353,6 px für 272 px)", () => {
    expect(effectiveZoom(272, 272)).toBe(1);
    expect(effectiveZoom(353.6, 272)).toBeCloseTo(1.3, 10);
  });

  it("ohne Layout-Breite (noch nicht geöffnet) oder mit NaN: unverzerrt", () => {
    expect(effectiveZoom(353.6, 0)).toBe(1);
    expect(effectiveZoom(Number.NaN, 272)).toBe(1);
  });

  it("rechnet einen visuellen Punkt relativ zum Elementursprung in Layout-Pixel zurück", () => {
    const origin = { x: 100, y: 50 };
    // 13 visuelle px ins Feld sind bei 130 % genau 10 Layout-px.
    expect(toLayoutPoint({ x: 113, y: 76 }, origin, 1.3)).toEqual({ x: 110, y: 70 });
    expect(toLayoutPoint({ x: 113, y: 76 }, origin, 1)).toEqual({ x: 113, y: 76 });
  });

  it("korrigiert nur bei echter Abweichung — 100 % bleibt unangetastet", () => {
    expect(needsZoomFix(1)).toBe(false);
    expect(needsZoomFix(1.0005)).toBe(false);
    expect(needsZoomFix(1.3)).toBe(true);
    expect(needsZoomFix(0.7)).toBe(true);
  });
});

/** BUG-0329: Halten beginnt die Auswahl, Ziehen vorher ist ein Wischen. */
describe("createLongPress", () => {
  function setup() {
    let fired: (() => void) | undefined;
    const cleared: unknown[] = [];
    const onStart = vi.fn();
    const gesture = createLongPress(onStart, {
      setTimer: (fn) => {
        fired = fn;
        return "timer";
      },
      clearTimer: (h) => cleared.push(h),
    });
    return { gesture, onStart, cleared, fire: () => fired?.() };
  }

  it("Halten bis LONG_PRESS_MS startet die Auswahl am Druckpunkt", () => {
    const { gesture, onStart, fire } = setup();
    gesture.start({ x: 10, y: 20 });
    expect(onStart).not.toHaveBeenCalled();
    fire();
    expect(onStart).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(gesture.move({ x: 60, y: 20 })).toBe("select");
    expect(gesture.end()).toBe("select");
  });

  it("Ziehen über TOUCH_SLOP_PX vor dem Halten ist ein Wischen — kein Start, Timer weg", () => {
    const { gesture, onStart, cleared, fire } = setup();
    gesture.start({ x: 10, y: 20 });
    expect(gesture.move({ x: 10 + TOUCH_SLOP_PX - 1, y: 20 })).toBe("pending");
    expect(gesture.move({ x: 10, y: 20 + TOUCH_SLOP_PX + 1 })).toBe("scroll");
    fire();
    expect(onStart).not.toHaveBeenCalled();
    expect(cleared).toEqual(["timer"]);
    expect(gesture.end()).toBe("scroll");
  });

  it("Loslassen vor dem Halten ist ein Tipp (Browser-Standard bleibt)", () => {
    const { gesture, onStart, cleared } = setup();
    gesture.start({ x: 0, y: 0 });
    expect(gesture.end()).toBe("tap");
    expect(onStart).not.toHaveBeenCalled();
    expect(cleared).toEqual(["timer"]);
  });

  it("cancel (zweiter Finger, touchcancel) entwaffnet ohne Start", () => {
    const { gesture, onStart, cleared, fire } = setup();
    gesture.start({ x: 0, y: 0 });
    gesture.cancel();
    fire();
    expect(onStart).not.toHaveBeenCalled();
    expect(cleared).toEqual(["timer"]);
    expect(gesture.end()).toBe("scroll");
  });

  it("Standard: 450 ms Haltdauer, 10 px Slop", () => {
    expect(LONG_PRESS_MS).toBe(450);
    expect(TOUCH_SLOP_PX).toBe(10);
  });
});

/** BUG-0335: die Auswahl-Geste darf den Fokus nicht ändern (keine Bildschirmtastatur, kein Resize). */
describe("runKeepingFocus", () => {
  const field = () => ({ focus: vi.fn(), blur: vi.fn() });

  it("stellt den vorherigen Fokus wieder her, wenn xterm die Textarea fokussiert", () => {
    const input = field();
    const textarea = field();
    const doc = { activeElement: input as unknown, body: {} };
    runKeepingFocus(doc, () => { doc.activeElement = textarea; });
    expect(input.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(textarea.blur).not.toHaveBeenCalled();
  });

  it("nimmt der Textarea den Fokus, wenn vorher nichts (der body) fokussiert war", () => {
    const body = {};
    const textarea = field();
    const doc = { activeElement: body as unknown, body };
    runKeepingFocus(doc, () => { doc.activeElement = textarea; });
    expect(textarea.blur).toHaveBeenCalledTimes(1);
  });

  it("lässt einen unveränderten Fokus in Ruhe", () => {
    const textarea = field();
    const doc = { activeElement: textarea as unknown, body: {} };
    runKeepingFocus(doc, () => undefined);
    expect(textarea.focus).not.toHaveBeenCalled();
    expect(textarea.blur).not.toHaveBeenCalled();
  });
});
