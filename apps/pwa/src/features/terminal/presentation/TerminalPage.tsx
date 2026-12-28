import { useEffect, useRef, useState } from "preact/hooks";
import type { Terminal } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { useTerminalFrame } from "../application/frame-context.ts";
import type { TerminalStream } from "../application/ports.ts";
import { TerminalKeys } from "./TerminalKeys.tsx";
import { TerminalSearch } from "./TerminalSearch.tsx";
import { TerminalToolbar } from "./TerminalToolbar.tsx";
import { useTerminalTargets } from "../application/use-terminal-targets.ts";
import { useTerminalConnection } from "../application/use-terminal-connection.ts";
import { useTerminalClipboard } from "../application/use-terminal-clipboard.ts";
import { bufferText } from "../domain/buffer-text.ts";
import { OutputText } from "./OutputText.tsx";
import { PasteDialog } from "./PasteDialog.tsx";
import { useXterm } from "./use-xterm.ts";
import { tTerminal } from "../i18n.ts";

/**
 * ADR-0087: Allowlist-Terminals über Hub-SSH/`script`.
 * Ohne Config: Hinweis. Mit Ziel: xterm + Ticket-WebSocket.
 */
export function TerminalPage() {
  const terminalFrame = useTerminalFrame();
  const [selected, setSelected] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [scrolledBack, setScrolledBack] = useState(false);
  const [place, setPlace] = useState("");
  const [outputText, setOutputText] = useState<string | null>(null);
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
  const clipRef = useRef<{ offer(text: string): void; copy(): void }>({ offer: () => {}, copy: () => {} });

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
      setPlace("");
    },
    onBlock: (text) => clipRef.current.offer(text),
  });

  const targets = useTerminalTargets({ setSelected, setError, connectRef });

  useXterm({ hostRef, pageRef, termRef, searchRef, fitRef, wsRef, selectModeRef, clipRef }, setHasSelection, setScrolledBack, setPlace);

  const clip = useTerminalClipboard({ termRef, wsRef, setError, leaveSelectMode });
  const copySelection = () => void clip.copy();
  clipRef.current = { offer: clip.offer, copy: copySelection };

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
      <TerminalToolbar targets={targets} selected={selected} state={state} coarse={coarse} mac={mac} hasSelection={hasSelection} copied={clip.copied} place={place} searchOpen={searchOpen} selectMode={selectMode}
        onSelect={setSelected} onConnect={() => void connect(selected)} onEnd={endSession} onPaste={clip.paste} onCopy={copySelection} onToggleSearch={toggleSearch}
        onShowText={() => setOutputText(termRef.current ? bufferText(termRef.current.buffer.active) : "")} onOpenFiles={terminalFrame.openFiles}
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
      {clip.pending && <PasteDialog review={clip.pending} target={targets?.find((entry) => entry.id === selected)?.label ?? selected} connected={state === "open"} />}
      {outputText !== null && <OutputText text={outputText} copied={clip.copied} onCopy={() => void clip.copyText(outputText)} onClose={() => setOutputText(null)} />}
      {error && <p class="ui-error" role="alert">{error}</p>}
      <div class="terminal-surface">
        <div class={selectMode ? "terminal-host terminal-selecting" : "terminal-host"} ref={hostRef} data-testid="terminal-xterm" />
        {/* Nur vor der ersten Verbindung: über der Ausgabe steht nie etwas (EPIC-P128). */}
        {state === "idle" && <span class="brand-cube brand-cube--large terminal-idle" aria-hidden="true" />}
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
