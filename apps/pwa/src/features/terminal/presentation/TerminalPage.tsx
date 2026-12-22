import { useEffect, useRef, useState } from "preact/hooks";
import type { Terminal } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import type { TerminalTarget } from "@ancientvoid/contracts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { useTerminalFrame } from "../application/frame-context.ts";
import type { TerminalStream } from "../application/ports.ts";
import { TerminalKeys } from "./TerminalKeys.tsx";
import { TerminalSearch } from "./TerminalSearch.tsx";
import { TerminalToolbar } from "./TerminalToolbar.tsx";
import { useTerminalConnection } from "../application/use-terminal-connection.ts";
import { useXterm } from "./use-xterm.ts";
import { tTerminal } from "../i18n.ts";

/**
 * ADR-0087: Allowlist-Terminals über Hub-SSH/`script`.
 * Ohne Config: Hinweis. Mit Ziel: xterm + Ticket-WebSocket.
 */
export function TerminalPage() {
  const terminalFrame = useTerminalFrame();
  const ports = terminalFrame;
  const [targets, setTargets] = useState<TerminalTarget[] | null>(null);
  const [selected, setSelected] = useState<string>("");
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
  const hostRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<TerminalStream | null>(null);
  const clipRef = useRef<{ paste(): void; copy(): void }>({ paste: () => {}, copy: () => {} });

  const { state, sticky, toggleSticky, onSpecialKey, connect, connectRef, endSession } = useTerminalConnection({
    termRef,
    fitRef,
    wsRef,
    setError,
    setSelected,
    onReconnect: () => {
      leaveSelectMode();
      setSearchOpen(false);
      setScrolledBack(false);
    },
  });

  useEffect(() => {
    let alive = true;
    void ports.api.terminals()
      .then((list) => {
        if (!alive) return;
        setTargets(list.terminals);
        const last = ports.last.read();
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

  useXterm({ hostRef, pageRef, termRef, searchRef, fitRef, wsRef, selectModeRef, clipRef }, setHasSelection, setScrolledBack);

  /** Toolbar-Weg fürs Einfügen (Handy ohne Tastatur); Shortcut nimmt den nativen Pfad. */
  const pasteFromClipboard = () => {
    const term = termRef.current;
    const read = ports.clipboard.read;
    if (!term || !read) {
      setError(tTerminal("terminal.clipboard_unsupported"));
      return;
    }
    read()
      .then((text) => {
        if (text) term.paste(text);
      })
      .catch(() => setError(tTerminal("terminal.clipboard_denied")));
  };

  const copySelection = () => {
    const selection = termRef.current?.getSelection() ?? "";
    if (!selection) {
      setError(tTerminal("terminal.copy_empty"));
      return;
    }
    setError(null);
    leaveSelectMode();
    ports.clipboard.copy(selection);
  };

  clipRef.current = { paste: pasteFromClipboard, copy: copySelection };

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
      <TerminalToolbar targets={targets} selected={selected} state={state} coarse={coarse} mac={mac} hasSelection={hasSelection} searchOpen={searchOpen} selectMode={selectMode}
        onSelect={setSelected} onConnect={() => void connect(selected)} onEnd={endSession} onPaste={pasteFromClipboard} onCopy={copySelection} onToggleSearch={toggleSearch}
        onToggleSelect={() => {
          selectModeRef.current = !selectModeRef.current;
          setSelectMode(selectModeRef.current);
        }} />
      {searchOpen && searchRef.current && <TerminalSearch search={searchRef.current} onClose={closeSearch} />}
      {empty && (
        <div data-testid="terminal-empty">
          <EmptyState text={tTerminal("terminal.no_targets")} />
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
            {tTerminal("terminal.jump_latest")}
          </Button>
        )}
      </div>
      {coarse && (
        <TerminalKeys disabled={state !== "open"} sticky={sticky} onToggleSticky={toggleSticky} onKey={onSpecialKey} />
      )}
    </div>
  );
}
