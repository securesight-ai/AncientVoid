import { t } from "../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import "@xterm/xterm/css/xterm.css";
import { hubApi, type TerminalTarget } from "../../shared/api.ts";
import { Button, EmptyState } from "../../shared/ui/index.ts";
import { TERMINAL_CLOSE_END } from "@ancientvoid/contracts";
import { buildTerminalTheme } from "./terminal-theme.ts";
import { clipboardShortcut } from "./terminal-clipboard.ts";
import { copyIntoShelf } from "../../shared/clipboard-copy.ts";
import { encodeSpecialKey, NO_MODS, transformInput, type KeyModifiers, type SpecialKey } from "./terminal-keys.ts";
import { keyboardInset } from "./terminal-viewport.ts";
import { installTerminalPointer } from "./terminal-pointer.ts";
import { TerminalKeys } from "./TerminalKeys.tsx";
import { TerminalSearch } from "./TerminalSearch.tsx";

function cssColor(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

type ConnState = "idle" | "connecting" | "open" | "closed" | "error";

/** Letzte Hub-Sitzung: Tab verlassen trennt nur, Zurückkommen hängt wieder an. */
const LAST_KEY = "ancientvoid.terminal.last";
type LastSession = { target: string; session: string };

function readLast(): LastSession | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as LastSession | null;
    return v && typeof v.target === "string" && typeof v.session === "string" ? v : null;
  } catch {
    return null;
  }
}

function writeLast(v: LastSession | null): void {
  if (v) localStorage.setItem(LAST_KEY, JSON.stringify(v));
  else localStorage.removeItem(LAST_KEY);
}

/**
 * ADR-0087: Allowlist-Terminals über Hub-SSH/`script`.
 * Ohne Config: Hinweis. Mit Ziel: xterm + Ticket-WebSocket.
 */
export function TerminalPage() {
  const [targets, setTargets] = useState<TerminalTarget[] | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [state, setState] = useState<ConnState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [scrolledBack, setScrolledBack] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // ADR-0087 Nachtrag 2026-12-01: Markier-Modus für Touch-Geräte — Ziehen
  // markiert ohne Langdruck (Scrollen ist dabei aus). State fürs Rendern,
  // Ref für die Touch-Behandlung im gemounteten Effekt. Beendet: Kopieren,
  // erneutes Tippen, neue Verbindung.
  const [coarse] = useState(() => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
  const mac = navigator.platform.startsWith("Mac");
  const [selectMode, setSelectMode] = useState(false);
  const selectModeRef = useRef(false);
  const leaveSelectMode = () => {
    selectModeRef.current = false;
    setSelectMode(false);
  };
  // ADR-0087 Nachtrag 2026-11-28: Sticky-Modifikatoren der Tastenleiste —
  // State fürs Rendern, Ref für die onData-Bearbeitung im gemounteten Effekt.
  const [sticky, setSticky] = useState<KeyModifiers>(NO_MODS);
  const stickyRef = useRef<KeyModifiers>(NO_MODS);
  const hostRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const dataDispRef = useRef<{ dispose(): void } | null>(null);
  const connectRef = useRef<(target: string) => Promise<void>>(async () => {});
  const clipRef = useRef<{ paste(): void; copy(): void }>({ paste: () => {}, copy: () => {} });

  useEffect(() => {
    let alive = true;
    void hubApi.terminals()
      .then((list) => {
        if (!alive) return;
        setTargets(list.terminals);
        const last = readLast();
        const resume = last && list.terminals.some((t) => t.id === last.target) ? last : null;
        if (resume) {
          setSelected(resume.target);
          void connectRef.current(resume.target);
        } else if (list.terminals[0]) setSelected(list.terminals[0].id);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setTargets([]);
        setError(err instanceof Error ? err.message : "Liste nicht ladbar");
      });
    return () => {
      alive = false;
    };
  }, []);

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
    // Copy/Paste-Shortcuts (ADR-0087 Nachtrag 2026-11-23): paste wird nicht
    // abgefangen, sondern nur aus xterms Tastenlogik genommen (false) — der
    // Browser feuert dann sein natives paste-Event auf xterms Textarea und
    // xterm fügt selbst ein (Bracketed Paste inklusive, kein Berechtigungs-
    // prompt). Copy schreibt die Markierung über den einen Weg (ADR-0090).
    term.attachCustomKeyEventHandler((ev) => {
      const action = clipboardShortcut(ev, term.hasSelection());
      if (!action) return true;
      if (action === "copy") {
        ev.preventDefault();
        clipRef.current.copy();
      }
      return false;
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
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "r", cols, rows }));
    });
    const onResize = () => fit.fit();
    // Toolbar und Statusmeldungen verändern die Fläche auch ohne Fenster-Resize.
    const hostResize = new ResizeObserver(onResize);
    hostResize.observe(el);
    window.addEventListener("resize", onResize);
    return () => {
      hostResize.disconnect();
      window.removeEventListener("resize", onResize);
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
    const update = () => {
      const inset = keyboardInset({
        layoutHeight: document.documentElement.clientHeight,
        visualHeight: vv.height,
        visualTop: vv.offsetTop,
        scale: vv.scale,
      });
      root.style.setProperty("--terminal-kb-inset", `${inset}px`);
      fitRef.current?.fit();
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.style.removeProperty("--terminal-kb-inset");
    };
  }, []);

  /** Beendet die Shell im Hub; bloßes Verlassen des Tabs trennt nur. */
  const endSession = () => {
    dataDispRef.current?.dispose();
    dataDispRef.current = null;
    wsRef.current?.close(TERMINAL_CLOSE_END, "end");
    wsRef.current = null;
    writeLast(null);
    setState("closed");
  };

  /** Toolbar-Weg fürs Einfügen (Handy ohne Tastatur); Shortcut nimmt den nativen Pfad. */
  const pasteFromClipboard = () => {
    const term = termRef.current;
    if (!term || !navigator.clipboard?.readText) {
      setError(t("terminal.clipboard_unsupported"));
      return;
    }
    navigator.clipboard
      .readText()
      .then((text) => {
        if (text) term.paste(text);
      })
      .catch(() => setError(t("terminal.clipboard_denied")));
  };

  const copySelection = () => {
    const selection = termRef.current?.getSelection() ?? "";
    if (!selection) {
      setError(t("terminal.copy_empty"));
      return;
    }
    setError(null);
    leaveSelectMode();
    void copyIntoShelf(selection, "markierung");
  };

  clipRef.current = { paste: pasteFromClipboard, copy: copySelection };

  /** Eingabe ans Terminal-Ziel — Tastenleiste und Sticky-Pfad teilen diesen Weg. */
  const sendInput = (data: string) => {
    const ws = wsRef.current;
    if (data && ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "i", d: data }));
  };

  const clearSticky = () => {
    if (stickyRef.current.ctrl || stickyRef.current.alt) {
      stickyRef.current = NO_MODS;
      setSticky(NO_MODS);
    }
  };

  const toggleSticky = (mod: "ctrl" | "alt") => {
    const next: KeyModifiers = { ...stickyRef.current, [mod]: !stickyRef.current[mod] };
    stickyRef.current = next;
    setSticky(next);
  };

  const onSpecialKey = (key: SpecialKey) => {
    const term = termRef.current;
    const modes = { applicationCursorKeys: term?.modes.applicationCursorKeysMode ?? false };
    sendInput(encodeSpecialKey(key, modes, stickyRef.current));
    clearSticky();
  };

  const connect = async (target: string) => {
    if (!target || !termRef.current) return;
    setError(null);
    setState("connecting");
    leaveSelectMode();
    setSearchOpen(false);
    setScrolledBack(false);
    termRef.current.reset();
    dataDispRef.current?.dispose();
    dataDispRef.current = null;
    wsRef.current?.close();
    try {
      fitRef.current?.fit();
      const cols = termRef.current.cols;
      const rows = termRef.current.rows;
      const last = readLast();
      const resume = last?.target === target ? last.session : undefined;
      const { ticket } = await hubApi.terminalTicket(target);
      const ws = new WebSocket(hubApi.terminalStreamUrl(target, ticket, cols, rows, resume));
      wsRef.current = ws;
      ws.addEventListener("open", () => {
        setState("open");
        termRef.current?.focus();
      });
      ws.addEventListener("message", (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as { t: string; d?: string; m?: string; code?: number; id?: string };
          if (frame.t === "o" && frame.d) termRef.current?.write(frame.d);
          else if (frame.t === "s" && frame.id) writeLast({ target, session: frame.id });
          else if (frame.t === "e") {
            setError(frame.m ?? "Fehler");
            setState("error");
          } else if (frame.t === "x") {
            termRef.current?.writeln(`\r\n[exit ${frame.code ?? "?"}]`);
            writeLast(null);
            setState("closed");
          }
        } catch {
          /* ignore malformed */
        }
      });
      ws.addEventListener("close", () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          setState((s) => (s === "open" || s === "connecting" ? "closed" : s));
        }
      });
      ws.addEventListener("error", () => {
        setError("WebSocket-Fehler");
        setState("error");
      });
      dataDispRef.current = termRef.current.onData((data) => {
        // Sticky Ctrl/Alt (ADR-0087 Nachtrag 2026-11-28): der nächste einzelne
        // Buchstabe aus der Bildschirmtastatur wird kombiniert (\x03 für
        // Ctrl+C), alles andere geht unverändert durch — danach entwaffnen.
        const out = transformInput(data, stickyRef.current);
        clearSticky();
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "i", d: out.data }));
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verbindung fehlgeschlagen");
      setState("error");
    }
  };

  connectRef.current = connect;

  // Zurück in die App (Handy war im Hintergrund): getrennte Sitzung wieder anhängen.
  useEffect(() => {
    const onVisible = () => {
      const last = readLast();
      if (document.visibilityState === "visible" && !wsRef.current && last) {
        setSelected(last.target);
        void connectRef.current(last.target);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const empty = targets !== null && targets.length === 0;
  const closeSearch = () => {
    setSearchOpen(false);
    termRef.current?.focus();
  };
  const toggleSearch = () => {
    if (searchOpen) {
      closeSearch();
      return;
    }
    const term = termRef.current;
    if (!term) return;
    if (!searchRef.current) {
      const search = new SearchAddon();
      term.loadAddon(search);
      searchRef.current = search;
    }
    setSearchOpen(true);
  };

  return (
    <div class="terminal-page" data-testid="terminal-page" ref={pageRef}>
      <header class="terminal-toolbar">
        <label class="terminal-target">
          <span class="sr-only">{t("newsession.target")}</span>
          <select
            value={selected}
            disabled={!targets?.length || state === "connecting" || state === "open"}
            onChange={(e) => setSelected((e.target as HTMLSelectElement).value)}
            aria-label={t("terminal.terminal_target")}
          >
            {(targets ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
            {empty && <option value="">{t("terminal.no_targets2")}</option>}
          </select>
        </label>
        {state === "open" || state === "connecting" ? (
          <Button onClick={endSession} disabled={state === "connecting"}>{t("terminal.quit")}</Button>
        ) : (
          <Button variant="primary" onClick={() => void connect(selected)} disabled={!selected || empty}>
            {t("common.connect")}
          </Button>
        )}
        {/* ADR-0087 Nachtrag 2026-11-23: Einfügen/Kopieren auch ohne
            Tastatur (Handy) — Shortcuts decken den PC ab. */}
        <Button size="sm" onClick={pasteFromClipboard} disabled={state !== "open"}>{t("terminal.paste")}</Button>
        <Button
          size="sm"
          onClick={copySelection}
          disabled={state !== "open" || !hasSelection}
          data-tip={coarse ? undefined : t(mac ? "terminal.copy_shortcut_mac" : "terminal.copy_shortcut")}
          aria-keyshortcuts={mac ? "Meta+Shift+C" : "Control+Shift+C"}
        >
          {t("terminal.copy")}
        </Button>
        {!coarse && (
          <Button size="sm" aria-expanded={searchOpen} disabled={state !== "open"} onClick={toggleSearch}>
            {t("terminal.search")}
          </Button>
        )}
        {coarse && (
          <Button
            size="sm"
            variant={selectMode ? "primary" : undefined}
            aria-pressed={selectMode}
            title={t("terminal.select_mode_hint")}
            disabled={state !== "open"}
            onClick={() => {
              selectModeRef.current = !selectModeRef.current;
              setSelectMode(selectModeRef.current);
            }}
          >
            {t("terminal.select_mode")}
          </Button>
        )}
        <span class="terminal-state dim" aria-live="polite">
          {state === "idle" && "bereit"}
          {state === "connecting" && "verbinde…"}
          {state === "open" && "verbunden"}
          {state === "closed" && "getrennt"}
          {state === "error" && "Fehler"}
        </span>
      </header>
      {searchOpen && searchRef.current && <TerminalSearch search={searchRef.current} onClose={closeSearch} />}
      {empty && (
        <div data-testid="terminal-empty">
          <EmptyState text={t("terminal.no_targets")} />
        </div>
      )}
      {error && <p class="ui-error" role="alert">{error}</p>}
      <div class="terminal-surface">
        <div class={selectMode ? "terminal-host terminal-selecting" : "terminal-host"} ref={hostRef} data-testid="terminal-xterm" />
        {!coarse && scrolledBack && (
          <Button
            class="terminal-jump"
            size="sm"
            onClick={() => {
              termRef.current?.scrollToBottom();
              termRef.current?.focus();
            }}
          >
            {t("terminal.jump_latest")}
          </Button>
        )}
      </div>
      {coarse && (
        <TerminalKeys disabled={state !== "open"} sticky={sticky} onToggleSticky={toggleSticky} onKey={onSpecialKey} />
      )}
    </div>
  );
}
