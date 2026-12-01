/**
 * ADR-0087 Nachtrag 2026-12-01: Zeiger fürs xterm-Terminal — Zoom und Touch.
 *
 * xterm.js rechnet Treffer in Layout-Pixeln (Zellmaße aus measureText), bekommt
 * aber visuelle Pixel (clientX, getBoundingClientRect). Unter `html { zoom }`
 * (ui-scale.ts) weichen beide um den Zoom-Faktor — Auswahl, Links und
 * Mausberichte trafen daneben (BUG-0330). Und xterm hört nur auf
 * Mausereignisse: Chrome (Android) erzeugt für einen Touch-Drag keine
 * synthetischen, am Handy markierte nichts (BUG-0329).
 *
 * Rein rechnen: effectiveZoom/toLayoutPoint und die Langdruck-Geste
 * (createLongPress). installTerminalPointer verdrahtet beides mit dem DOM.
 */

export interface Point {
  x: number;
  y: number;
}

/** Ab dieser Abweichung wird umgerechnet — schließt Messrauschen bei 100 % aus. */
const ZOOM_EPSILON = 0.001;

/** Effektiver CSS-Zoom eines Elements: sichtbare Breite / Layoutbreite (1 = unverzerrt). */
export function effectiveZoom(visibleWidth: number, layoutWidth: number): number {
  return layoutWidth > 0 && Number.isFinite(visibleWidth) ? visibleWidth / layoutWidth : 1;
}

export function needsZoomFix(zoom: number): boolean {
  return Math.abs(zoom - 1) > ZOOM_EPSILON;
}

/** Visuellen Punkt in xterms Layout-Pixel zurückrechnen (relativ zum Elementursprung). */
export function toLayoutPoint(p: Point, origin: Point, zoom: number): Point {
  return { x: origin.x + (p.x - origin.x) / zoom, y: origin.y + (p.y - origin.y) / zoom };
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

/** Ereignisse, deren Koordinaten xterm in Zellen umrechnet. */
const MOUSE_TYPES = ["mousedown", "mousemove", "mouseup", "auxclick", "contextmenu"] as const;

/** Nach einer Auswahl-Geste: Chromes Kompatibilitäts-Mausereignisse würden die frische Auswahl löschen. */
const COMPAT_MOUSE_GRACE_MS = 500;

/** Chrome: Ereignis entstand aus einem Touch (InputDeviceCapabilities). */
function firesTouchEvents(ev: Event): boolean {
  return Boolean((ev as Event & { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities?.firesTouchEvents);
}

/**
 * Verdrahtet beide Korrekturen mit dem DOM und gibt die Freigabe zurück.
 *
 * Maus (Capture am Dokument, vor xterm): unter Zoom ≠ 1 wird das Ereignis
 * gestoppt und mit umgerechneten Koordinaten neu ausgelöst; xterms
 * preventDefault wird gespiegelt, damit Fokus und Standardverhalten wie
 * ohne Zoom bleiben. Bei 100 % läuft alles unverändert durch.
 *
 * Touch (auf der Screen-Fläche): Langdruck → mousedown im Wortmodus
 * (detail 2, wie native Textauswahl), Ziehen → mousemove, Loslassen →
 * mouseup — jeweils mit preventDefault gegen Scrollen, Kompatibilitäts-
 * maus und Langdruck-Menü. Kurzer Tipp und Wischen bleiben beim Browser.
 */
export function installTerminalPointer({ host, screen }: TerminalPointerTarget): () => void {
  const doc = screen.ownerDocument;
  const view = doc.defaultView;
  const frame = (): Point & { zoom: number } => {
    const rect = screen.getBoundingClientRect();
    return { x: rect.left, y: rect.top, zoom: effectiveZoom(rect.width, parseFloat(screen.style.width)) };
  };

  let redispatching = false;
  let dragging = false;
  let tracking = false;
  let swallowMouseUntil = 0;

  /** Synthetisches Mausereignis, in Layout-Pixel umgerechnet; true = xterm hat preventDefault gerufen. */
  const fire = (type: string, target: EventTarget, p: Point, init: MouseEventInit): boolean => {
    const origin = frame();
    const at = needsZoomFix(origin.zoom) ? toLayoutPoint(p, origin, origin.zoom) : p;
    const clone = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view, clientX: at.x, clientY: at.y, ...init });
    redispatching = true;
    try {
      target.dispatchEvent(clone);
      return clone.defaultPrevented;
    } finally {
      redispatching = false;
    }
  };

  const modifiers = (ev: MouseEvent): MouseEventInit => ({
    detail: ev.detail,
    button: ev.button,
    buttons: ev.buttons,
    altKey: ev.altKey,
    ctrlKey: ev.ctrlKey,
    metaKey: ev.metaKey,
    shiftKey: ev.shiftKey,
    relatedTarget: ev.relatedTarget,
  });

  const onMouse = (ev: MouseEvent): void => {
    if (redispatching) return;
    if (ev.type === "mouseup") dragging = false;
    // Touch-Langdruck: Chromes Menü würde xterms Textarea fokussieren (Bildschirmtastatur).
    if (ev.type === "contextmenu" && (tracking || performance.now() < swallowMouseUntil)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (performance.now() < swallowMouseUntil && firesTouchEvents(ev)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    const inside = ev.target instanceof Node && host.contains(ev.target);
    if (!inside && !dragging) return;
    if (ev.type === "mousedown") dragging = true;
    if (!needsZoomFix(frame().zoom)) return;
    const prevented = fire(ev.type, ev.target ?? screen, { x: ev.clientX, y: ev.clientY }, modifiers(ev));
    ev.stopImmediatePropagation();
    if (prevented) ev.preventDefault();
  };

  const gesture = createLongPress((p) => fire("mousedown", screen, p, { detail: 2, button: 0, buttons: 1 }));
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
      fire("mousemove", screen, p, { button: 0, buttons: 1 });
    }
  };
  const onTouchEnd = (ev: TouchEvent): void => {
    if (!tracking) return;
    const p = touchPoint(ev);
    const result = gesture.end();
    tracking = false;
    if (result !== "select" || !p) return;
    ev.preventDefault();
    fire("mouseup", screen, p, { detail: 2, button: 0, buttons: 0 });
    swallowMouseUntil = performance.now() + COMPAT_MOUSE_GRACE_MS;
  };
  const onTouchCancel = (): void => {
    if (!tracking) return;
    tracking = false;
    gesture.cancel();
  };

  for (const type of MOUSE_TYPES) doc.addEventListener(type, onMouse, true);
  screen.addEventListener("touchstart", onTouchStart, { passive: false });
  screen.addEventListener("touchmove", onTouchMove, { passive: false });
  screen.addEventListener("touchend", onTouchEnd, { passive: false });
  screen.addEventListener("touchcancel", onTouchCancel, { passive: false });
  return () => {
    for (const type of MOUSE_TYPES) doc.removeEventListener(type, onMouse, true);
    screen.removeEventListener("touchstart", onTouchStart);
    screen.removeEventListener("touchmove", onTouchMove);
    screen.removeEventListener("touchend", onTouchEnd);
    screen.removeEventListener("touchcancel", onTouchCancel);
  };
}
