/**
 * ADR-0087 Nachtrag 2026-11-28: Tastatur-Overlay messen. Wo das Layout beim
 * Aufgehen der Bildschirmtastatur nicht mitschrumpft (iOS Safari, ältere
 * Browser), verdeckt sie die Tastenleiste. Der abgedeckte Streifen ist
 * Layout-Höhe minus sichtbarem Bereich — mit
 * `interactive-widget=resizes-content` (Chrome/PWA, Meta-Viewport) schrumpft
 * das Layout mit und der Streifen bleibt 0; der Fallback wird dann inert.
 * Rein gerechnet — die Seite (TerminalPage) setzt das Ergebnis als
 * CSS-Variable und passt das Terminal per fit an.
 */

export interface ViewportFrame {
  /** Layout-Viewport-Höhe (documentElement.clientHeight) — auf iOS unbeeinflusst von der Tastatur. */
  layoutHeight: number;
  /** visualViewport.height — der sichtbare Bereich in CSS-Pixeln. */
  visualHeight: number;
  /** visualViewport.offsetTop — Verschiebung des sichtbaren Bereichs nach unten. */
  visualTop: number;
  /** visualViewport.scale — Pinch-Zoom, keine Tastatur. */
  scale: number;
}

/** Kleinerer Streifen ist Adressleiste/Rahmen, keine Tastatur (Dutzend vs. Hunderte Pixel, vgl. fab-position.ts). */
export const KEYBOARD_INSET_MIN_PX = 80;

/** Zoom-Toleranz: bis hierhin gilt der Viewport als unzoomt. */
const ZOOM_MAX = 1.05;

/** Abgedeckter Streifen in ganzen Pixeln — 0 heißt: nichts zu kompensieren. */
export function keyboardInset(f: ViewportFrame): number {
  if (f.scale > ZOOM_MAX) return 0;
  const covered = Math.round(f.layoutHeight - f.visualTop - f.visualHeight);
  return covered >= KEYBOARD_INSET_MIN_PX ? covered : 0;
}

/** Um so viel schrumpft die Seite mindestens, wenn eine Bildschirmtastatur aufgeht. */
const KEYBOARD_SHRINK_MIN_PX = 120;

/**
 * EPIC-P128 T128.4: Ist die Bildschirmtastatur offen? Mit `resizes-content` schrumpft die
 * Seite gegenüber ihrer größten Höhe bei gleicher Breite, sonst bleibt ein verdeckter Streifen.
 */
export function keyboardOpen(f: { focused: boolean; inset: number; height: number; fullHeight: number }): boolean {
  return f.focused && (f.inset > 0 || f.fullHeight - f.height >= KEYBOARD_SHRINK_MIN_PX);
}
