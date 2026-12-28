import { useEffect } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import type { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import { buildTerminalTheme } from "../domain/terminal-theme.ts";
import { clipboardShortcut } from "../domain/terminal-clipboard.ts";
import { cleanPlace, placeFromOsc7 } from "../domain/place.ts";
import { keyboardInset, keyboardOpen } from "../domain/terminal-viewport.ts";
import { isSocketOpen } from "../domain/terminal-socket.ts";
import { installTerminalPointer } from "./terminal-pointer.ts";
import type { TerminalStream } from "../application/ports.ts";

type Ref<T> = { current: T };

export interface XtermRefs {
  hostRef: Ref<HTMLDivElement | null>;
  pageRef: Ref<HTMLDivElement | null>;
  termRef: Ref<Terminal | null>;
  searchRef: Ref<SearchAddon | null>;
  fitRef: Ref<FitAddon | null>;
  wsRef: Ref<TerminalStream | null>;
  selectModeRef: Ref<boolean>;
  clipRef: Ref<{ offer(text: string): void; copy(): void }>;
}

function cssColor(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Baut xterm einmal auf und hält es an Fläche und Bildschirmtastatur angepasst. */
export function useXterm(refs: XtermRefs, setHasSelection: (has: boolean) => void, setScrolledBack: (back: boolean) => void, setPlace: (place: string) => void): void {
  const { hostRef, pageRef, termRef, searchRef, fitRef, wsRef, selectModeRef, clipRef } = refs;
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const term = new Terminal({
      cursorBlink: true,
      macOptionClickForcesSelection: true,
      fontFamily: cssColor("--font-mono", "ui-monospace, monospace"),
      fontSize: 13,
      // ADR-0087 Nachtrag 2026-11-23: komplette ANSI-Palette aus den
      // App-Tokens; Cursor/Markierung/Magenta auf --accent.
      theme: buildTerminalTheme(cssColor),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;
    // ADR-0087 Nachtrag 2026-12-01: Maus unter UI-Zoom trifft die Zelle
    // (BUG-0330), Langdruck + Ziehen markiert am Handy (BUG-0329), in TUIs
    // mit Maus-Tracking nur mit erzwungener Auswahl (BUG-0333).
    const screen = el.querySelector<HTMLElement>(".xterm-screen");
    const offPointer = screen ? installTerminalPointer({
      host: el,
      screen,
      mouseTracking: () => (termRef.current?.modes.mouseTrackingMode ?? "none") !== "none",
      selectMode: () => selectModeRef.current,
    }) : () => {};
    // Copy/Paste-Shortcuts (ADR-0087 Nachtrag 2026-11-23): paste wird nur aus
    // xterms Tastenlogik genommen (false) — der Browser feuert dann sein natives
    // paste-Event (kein Berechtigungsprompt), das `onPaste` unten prüft
    // (EPIC-P128 T128.5). Copy schreibt die Markierung über den einen Weg (ADR-0090).
    term.attachCustomKeyEventHandler((ev) => {
      const action = clipboardShortcut(ev, term.hasSelection());
      if (!action) return true;
      if (action === "copy") {
        ev.preventDefault();
        clipRef.current.copy();
      }
      return false;
    });
    const onPaste = (ev: ClipboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      clipRef.current.offer(ev.clipboardData?.getData("text/plain") ?? "");
    };
    el.addEventListener("paste", onPaste, true);
    const titleDisp = term.onTitleChange((title) => setPlace(cleanPlace(title)));
    const cwdDisp = term.parser.registerOscHandler(7, (data) => {
      const place = placeFromOsc7(data);
      if (place) setPlace(place);
      return true;
    });
    const selDisp = term.onSelectionChange(() => setHasSelection(term.hasSelection()));
    const updateScroll = () => {
      const { viewportY, baseY } = term.buffer.active;
      setScrolledBack(viewportY < baseY);
    };
    const scrollDisp = term.onScroll(updateScroll);
    const bufferDisp = term.buffer.onBufferChange(updateScroll);
    // Fit-Änderungen (Fenster, Drehung, Layout) als r-Frame melden — der Hub
    // resized best effort per /proc + stty (ADR-0087 Nachtrag 2026-11-28).
    const resizeDisp = term.onResize(({ cols, rows }) => {
      updateScroll();
      const ws = wsRef.current;
      if (ws && isSocketOpen(ws)) ws.send(JSON.stringify({ t: "r", cols, rows }));
    });
    const onResize = () => fit.fit();
    // Toolbar und Statusmeldungen verändern die Fläche auch ohne Fenster-Resize.
    const hostResize = new ResizeObserver(onResize);
    hostResize.observe(el);
    window.addEventListener("resize", onResize);
    return () => {
      hostResize.disconnect();
      window.removeEventListener("resize", onResize);
      el.removeEventListener("paste", onPaste, true);
      titleDisp.dispose();
      cwdDisp.dispose();
      resizeDisp.dispose();
      scrollDisp.dispose();
      bufferDisp.dispose();
      selDisp.dispose();
      offPointer();
      wsRef.current?.close();
      wsRef.current = null;
      term.dispose();
      termRef.current = null;
      searchRef.current = null;
      fitRef.current = null;
    };
  }, []);

  /**
   * ADR-0087 Nachtrag 2026-11-28: Die Bildschirmtastatur darf die Tasten-
   * leiste nicht überdecken. Chrome/PWA schrumpft das Layout per
   * interactive-widget=resizes-content (Meta-Viewport) — dann ist der
   * gemessene Streifen 0. Wo das Layout nicht mitschrumpft (iOS, ältere
   * Browser), hebt der Fallback die Leiste über die Tastatur. Beide Wege
   * enden im fit → onResize → r-Frame → Live-Resize der PTY.
   */
  useEffect(() => {
    const root = pageRef.current;
    const vv = window.visualViewport;
    if (!root || !vv) return;
    const coarse = matchMedia("(pointer: coarse)").matches;
    let full = { width: 0, height: 0 };
    const update = () => {
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      full = { width, height: width === full.width ? Math.max(full.height, height) : height };
      const inset = keyboardInset({
        layoutHeight: height,
        visualHeight: vv.height,
        visualTop: vv.offsetTop,
        scale: vv.scale,
      });
      root.style.setProperty("--terminal-kb-inset", `${inset}px`);
      // Bei offener Tastatur weicht die Navigation, sonst verdeckt das Dock die Tasten (52-terminal.css).
      root.toggleAttribute("data-keyboard", coarse && keyboardOpen({ focused: root.contains(document.activeElement), inset, height, fullHeight: full.height }));
      fitRef.current?.fit();
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    root.addEventListener("focusin", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.removeEventListener("focusin", update);
      root.style.removeProperty("--terminal-kb-inset");
    };
  }, []);
}
