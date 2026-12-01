import { describe, expect, it, vi } from "vitest";
import { LONG_PRESS_MS, TOUCH_SLOP_PX, createLongPress } from "../../../src/features/terminal/terminal-pointer.ts";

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
