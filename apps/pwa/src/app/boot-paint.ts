/**
 * P112 T112.72 — Prefaint-Setup aus main (max-lines); Shared-Installs als Ports.
 */
import { paintTheme, watchSystemTheme } from "./theme.ts";
import { applyLanguage } from "../shared/i18n/index.ts";
import { initAppearance } from "./appearance.ts";
import { presets } from "./presets.ts";
import { applyPinchZoom, pinchZoomAllowed } from "./zoom.ts";
import { applyCtxMotion, applyScale, ctxMotionOn } from "./ui-scale.ts";
import { getScale, installScaleShortcuts } from "./ui-scale.ts";
import { installBackdrop } from "./backdrop.ts";
import { installEdgeHide } from "./edge-hide.ts";
import { installKeyBadges } from "./key-badges.ts";
import { applyDepth3d, depth3dOn } from "./depth3d.ts";

export type BootPaintDeps = {
  installShortcutHints: () => void;
  installSoundUnlock: () => void;
  installLinkPolicy: (opts: {
    ownOrigin: () => string;
    standalone: () => boolean;
    oeffneFenster: (url: string) => Window | null;
    inAppNavigieren: (hash: string) => void;
    rueckmeldung: (url: string) => void;
  }) => void;
  copyIntoShelf: (text: string, kind: "text") => Promise<boolean>;
  openClipboardShelf: () => void;
};

/** Theme, Sprache, Skala und Shared-Installs vor dem ersten Paint. */
export function bootPaint(deps: BootPaintDeps): void {
  // T1.6-2: Theme vor dem ersten Paint (kein Dark-Flash). Chat-Fassade WP2: gemalt wird das
  // effektive Theme, gespeichert bleibt die Vorgabe — `paintTheme` schreibt nichts.
  paintTheme();
  watchSystemTheme();
  // EPIC-P61 (ADR-0101): <html lang> folgt der Geräte-Sprache, vor dem ersten Paint.
  applyLanguage();
  // EPIC-P34 T34.4: Akzentfarbe, Schrift und Größe dieses Geräts, ebenfalls vor dem ersten Paint.
  initAppearance();
  presets.initPresentation();
  applyPinchZoom(pinchZoomAllowed());
  // EPIC-P20: UI scale (Ctrl+wheel, Ctrl +/−/0) and the context-bar shimmer, before the first paint.
  applyScale(getScale());
  applyCtxMotion(ctxMotionOn());
  const syncVisibility = () => document.documentElement.toggleAttribute("data-hidden", document.hidden);
  syncVisibility();
  document.addEventListener("visibilitychange", syncVisibility);
  // EPIC-P86 T86.1: Tiefenebene (Fensterflug) — Attribut vor dem ersten Paint, Standard an.
  applyDepth3d(depth3dOn());
  installBackdrop();
  installEdgeHide();
  installScaleShortcuts();
  installKeyBadges();
  // EPIC-P51 T51.8: Kürzel-Hinweis-Pill bei Klicks auf Elemente mit Shortcut.
  deps.installShortcutHints();
  // EPIC-P65: WebAudio-Wiedergabe — die erste Geste entsperrt den Context (Premortem P65-1).
  deps.installSoundUnlock();
  // EPIC-P85 T85.2/T85.3 (BUG-0290): Link-Policy vor dem ersten Paint.
  deps.installLinkPolicy({
    ownOrigin: () => window.location.origin,
    standalone: () => matchMedia("(display-mode: standalone)").matches,
    oeffneFenster: (url) => window.open(url, "_blank", "noopener"),
    inAppNavigieren: (hash) => {
      window.location.hash = hash;
    },
    rueckmeldung: (url) => {
      void deps.copyIntoShelf(url, "text").finally(() => deps.openClipboardShelf());
    },
  });
}
