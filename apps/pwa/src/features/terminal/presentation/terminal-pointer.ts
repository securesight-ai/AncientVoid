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

type TouchPhase = "idle" | "pending" | "scroll" | "select";
type TouchResult = "select" | "tap" | "scroll";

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
  /**
   * Die Anwendung fordert Mausereignisse an (herdr, vim): xterm schaltet dann
   * die Auswahl ab und meldet den Druck. Shift bzw. Option auf Mac
   * erzwingt die Auswahl und hält die Meldung zurück (BUG-0333).
   */
  mouseTracking?: () => boolean;
  /** Markier-Modus der Seite: Ziehen markiert sofort, ohne Langdruck. */
  selectMode?: () => boolean;
}

interface FocusLike {
  focus?: (options?: { preventScroll?: boolean }) => void;
  blur?: () => void;
}

/**
 * BUG-0335: xterm fokussiert seine Textarea bei *jedem* mousedown — auch beim synthetischen der
 * Auswahl-Geste. Am Handy öffnet das die Tastatur, `fit()` ändert die Zeilen, und xterm löscht die
 * Auswahl. Die Geste führt `run` aus und stellt den Fokus danach so wieder her, wie er vorher war.
 */
export function runKeepingFocus(doc: { activeElement: unknown; body?: unknown }, run: () => void): void {
  const before = doc.activeElement as FocusLike | null;
  run();
  const after = doc.activeElement as FocusLike | null;
  if (after === before) return;
  if (before && before !== doc.body && typeof before.focus === "function") before.focus({ preventScroll: true });
  else after?.blur?.();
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
 * Touch (auf der Screen-Fläche): Langdruck — oder im Markier-Modus das
 * bloße Antippen — → mousedown im Wortmodus (detail 2, wie native
 * Textauswahl), Ziehen → mousemove, Loslassen → mouseup, jeweils mit
 * preventDefault gegen Scrollen, Kompatibilitätsmaus und Langdruck-Menü.
 * Meldet die Anwendung Mausereignisse, trägt die Auswahlgeste Shift und Option
 * (xterms Zwang zur Auswahl). Kurzer Tipp und Wischen bleiben beim Browser.
 */
export function installTerminalPointer({ host, screen, mouseTracking, selectMode }: TerminalPointerTarget): () => void {
  const doc = screen.ownerDocument;
  const view = doc.defaultView;
  const frame = (): Point & { zoom: number } => {
    const rect = screen.getBoundingClientRect();
    return { x: rect.left, y: rect.top, zoom: effectiveZoom(rect.width, parseFloat(screen.style.width)) };
  };

  let redispatching = false;
  let dragging = false;
  let tracking = false;
  let active = false;
  let forced = false;
  let last: Point | null = null;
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

  // xterm prüft je nach Plattform Shift oder (mit macOptionClickForcesSelection) Option.
  const begin = (p: Point): void => {
    active = true;
    forced = mouseTracking?.() ?? false;
    last = p;
    runKeepingFocus(doc, () => fire("mousedown", screen, p, { detail: 2, button: 0, buttons: 1, shiftKey: forced, altKey: forced }));
  };
  const gesture = createLongPress(begin);
  const touchPoint = (ev: TouchEvent): Point | null => {
    const t = ev.touches[0] ?? ev.changedTouches[0];
    return t ? { x: t.clientX, y: t.clientY } : null;
  };
  const finish = (p: Point): void => {
    fire("mouseup", screen, p, { detail: 2, button: 0, buttons: 0, shiftKey: forced, altKey: forced });
    swallowMouseUntil = performance.now() + COMPAT_MOUSE_GRACE_MS;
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
    active = false;
    if (selectMode?.()) {
      ev.preventDefault();
      begin(p);
      return;
    }
    gesture.start(p);
  };
  const onTouchMove = (ev: TouchEvent): void => {
    if (!tracking) return;
    const p = touchPoint(ev);
    if (!p) return;
    if (!active && gesture.move(p) !== "select") return;
    active = true;
    last = p;
    ev.preventDefault();
    fire("mousemove", screen, p, { button: 0, buttons: 1, shiftKey: forced, altKey: forced });
  };
  const onTouchEnd = (ev: TouchEvent): void => {
    if (!tracking) return;
    const p = touchPoint(ev);
    if (!active) gesture.end();
    tracking = false;
    if (!active || !p) {
      active = false;
      return;
    }
    active = false;
    ev.preventDefault();
    finish(p);
  };
  // Browser übernimmt die Geste (touchcancel): Auswahl abschließen, damit xterms Drag nicht hängen bleibt.
  const onTouchCancel = (): void => {
    if (!tracking) return;
    if (active && last) finish(last);
    else gesture.cancel();
    tracking = false;
    active = false;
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
