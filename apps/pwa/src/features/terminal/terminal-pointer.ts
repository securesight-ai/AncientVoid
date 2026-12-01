/**
 * ADR-0087 Nachtrag 2026-12-01: Touch-Auswahl fürs xterm-Terminal.
 *
 * xterm.js hört nur auf Mausereignisse (SelectionService: mousedown/mousemove/
 * mouseup). Chrome (Android) erzeugt für einen Touch-Drag keine synthetischen
 * — am Handy markierte nichts, „Kopieren" blieb grau (BUG-0329).
 *
 * Rein gerechnet: die Langdruck-Geste (createLongPress).
 * installTerminalPointer übersetzt sie in xterms Mausereignisse.
 */

export interface Point {
  x: number;
  y: number;
}

/** Haltdauer bis die Auswahl beginnt — vor Chromes Langdruck-Menü (~500 ms). */
export const LONG_PRESS_MS = 450;
/** Fingerbewegung, ab der die Geste ein Wischen (Scrollen) ist. */
export const TOUCH_SLOP_PX = 10;

export type TouchPhase = "idle" | "pending" | "scroll" | "select";
export type TouchResult = "select" | "tap" | "scroll";

export interface LongPress {
  start(p: Point): void;
  /** Phase nach dem Zug: „scroll" heißt der Browser darf scrollen. */
  move(p: Point): TouchPhase;
  end(): TouchResult;
  cancel(): void;
}

export interface LongPressOptions {
  holdMs?: number;
  slopPx?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Langdruck-Geste: Halten bis holdMs startet die Auswahl (onStart mit dem
 * Druckpunkt); vorheriges Ziehen über slopPx ist ein Wischen und bricht ab.
 * Nach dem Start erweitert jedes Ziehen die Auswahl.
 */
export function createLongPress(onStart: (p: Point) => void, opts: LongPressOptions = {}): LongPress {
  const holdMs = opts.holdMs ?? LONG_PRESS_MS;
  const slopPx = opts.slopPx ?? TOUCH_SLOP_PX;
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let phase: TouchPhase = "idle";
  let anchor: Point | null = null;
  let timer: unknown;
  const stopTimer = (): void => {
    if (timer === undefined) return;
    clearTimer(timer);
    timer = undefined;
  };
  return {
    start(p) {
      anchor = p;
      phase = "pending";
      timer = setTimer(() => {
        timer = undefined;
        if (phase !== "pending" || !anchor) return;
        phase = "select";
        onStart(anchor);
      }, holdMs);
    },
    move(p) {
      if (phase === "pending" && anchor && Math.hypot(p.x - anchor.x, p.y - anchor.y) > slopPx) {
        stopTimer();
        phase = "scroll";
      }
      return phase;
    },
    end() {
      stopTimer();
      const was = phase;
      phase = "idle";
      anchor = null;
      return was === "select" ? "select" : was === "pending" ? "tap" : "scroll";
    },
    cancel() {
      stopTimer();
      phase = "idle";
      anchor = null;
    },
  };
}

export interface TerminalPointerTarget {
  /** Die Terminal-Fläche inkl. xterm — entscheidet, was „im Terminal" liegt. */
  host: HTMLElement;
  /** xterms `.xterm-screen`: Ziel der synthetischen Ereignisse der Touch-Auswahl. */
  screen: HTMLElement;
}

/** Nach einer Auswahl-Geste: Chromes Kompatibilitäts-Mausereignisse würden die frische Auswahl löschen. */
const COMPAT_MOUSE_GRACE_MS = 500;

/** Chrome: Ereignis entstand aus einem Touch (InputDeviceCapabilities). */
function firesTouchEvents(ev: Event): boolean {
  return Boolean((ev as Event & { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities?.firesTouchEvents);
}

/**
 * Verdrahtet die Geste mit dem DOM und gibt die Freigabe zurück.
 *
 * Touch (auf der Screen-Fläche): Langdruck → mousedown im Wortmodus
 * (detail 2, wie native Textauswahl), Ziehen → mousemove, Loslassen →
 * mouseup — jeweils mit preventDefault gegen Scrollen, Kompatibilitäts-
 * maus und Langdruck-Menü. Kurzer Tipp und Wischen bleiben beim Browser.
 */
export function installTerminalPointer({ screen }: TerminalPointerTarget): () => void {
  const doc = screen.ownerDocument;
  const view = doc.defaultView;
  let tracking = false;
  let swallowUntil = 0;

  const fire = (type: string, p: Point, init: MouseEventInit): void => {
    screen.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view, clientX: p.x, clientY: p.y, ...init }));
  };

  const onMouse = (ev: MouseEvent): void => {
    // Touch-Langdruck: Chromes Menü würde xterms Textarea fokussieren (Bildschirmtastatur).
    if (ev.type === "contextmenu" && (tracking || performance.now() < swallowUntil)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (performance.now() < swallowUntil && firesTouchEvents(ev)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  };

  const gesture = createLongPress((p) => fire("mousedown", p, { detail: 2, button: 0, buttons: 1 }));
  const touchPoint = (ev: TouchEvent): Point | null => {
    const t = ev.touches[0] ?? ev.changedTouches[0];
    return t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchStart = (ev: TouchEvent): void => {
    if (ev.touches.length !== 1) {
      gesture.cancel();
      tracking = false;
      return;
    }
    const p = touchPoint(ev);
    if (!p) return;
    tracking = true;
    gesture.start(p);
  };
  const onTouchMove = (ev: TouchEvent): void => {
    if (!tracking) return;
    const p = touchPoint(ev);
    if (p && gesture.move(p) === "select") {
      ev.preventDefault();
      fire("mousemove", p, { button: 0, buttons: 1 });
    }
  };
  const onTouchEnd = (ev: TouchEvent): void => {
    if (!tracking) return;
    const p = touchPoint(ev);
    const result = gesture.end();
    tracking = false;
    if (result !== "select" || !p) return;
    ev.preventDefault();
    fire("mouseup", p, { detail: 2, button: 0, buttons: 0 });
    swallowUntil = performance.now() + COMPAT_MOUSE_GRACE_MS;
  };
  const onTouchCancel = (): void => {
    if (!tracking) return;
    tracking = false;
    gesture.cancel();
  };

  doc.addEventListener("mousedown", onMouse, true);
  doc.addEventListener("mouseup", onMouse, true);
  doc.addEventListener("contextmenu", onMouse, true);
  screen.addEventListener("touchstart", onTouchStart, { passive: false });
  screen.addEventListener("touchmove", onTouchMove, { passive: false });
  screen.addEventListener("touchend", onTouchEnd, { passive: false });
  screen.addEventListener("touchcancel", onTouchCancel, { passive: false });
  return () => {
    doc.removeEventListener("mousedown", onMouse, true);
    doc.removeEventListener("mouseup", onMouse, true);
    doc.removeEventListener("contextmenu", onMouse, true);
    screen.removeEventListener("touchstart", onTouchStart);
    screen.removeEventListener("touchmove", onTouchMove);
    screen.removeEventListener("touchend", onTouchEnd);
    screen.removeEventListener("touchcancel", onTouchCancel);
  };
}
