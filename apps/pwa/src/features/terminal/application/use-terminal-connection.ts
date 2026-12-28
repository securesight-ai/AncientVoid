import { useEffect, useRef, useState } from "preact/hooks";
import type { Terminal } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import { TERMINAL_CLOSE_END } from "@ancientvoid/contracts";
import { useTerminalFrame } from "./frame-context.ts";
import { encodeSpecialKey, NO_MODS, transformInput, type KeyModifiers, type SpecialKey } from "../domain/terminal-keys.ts";
import type { TerminalStream } from "./ports.ts";
import { isUnbracketedBlock } from "../domain/paste.ts";
import { isSocketOpen } from "../domain/terminal-socket.ts";

type Ref<T> = { current: T };

export type ConnState = "idle" | "connecting" | "open" | "closed" | "error";

interface Args {
  termRef: Ref<Terminal | null>;
  fitRef: Ref<FitAddon | null>;
  wsRef: Ref<TerminalStream | null>;
  setError: (error: string | null) => void;
  setSelected: (target: string) => void;
  /** Zurücksetzen der Seite, bevor eine neue Verbindung entsteht. */
  onReconnect: () => void;
  /** Mehrzeiliger Block ohne Einfügeklammer: erst prüfen, nicht senden. */
  onBlock: (text: string) => void;
}

/** Verbinden, Beenden, Tasten und Wiederanhängen an die letzte Hub-Sitzung. */
export function useTerminalConnection({ termRef, fitRef, wsRef, setError, setSelected, onReconnect, onBlock }: Args) {
  const terminalFrame = useTerminalFrame();
  const ports = terminalFrame;
  const [state, setState] = useState<ConnState>("idle");
  // ADR-0087 Nachtrag 2026-11-28: Sticky-Modifikatoren der Tastenleiste —
  // State fürs Rendern, Ref für die onData-Bearbeitung im gemounteten Effekt.
  const [sticky, setSticky] = useState<KeyModifiers>(NO_MODS);
  const stickyRef = useRef<KeyModifiers>(NO_MODS);
  const dataDispRef = useRef<{ dispose(): void } | null>(null);
  const connectRef = useRef<(target: string) => Promise<void>>(async () => {});

  /** Beendet die Shell im Hub; bloßes Verlassen des Tabs trennt nur. */
  const endSession = () => {
    dataDispRef.current?.dispose();
    dataDispRef.current = null;
    wsRef.current?.close(TERMINAL_CLOSE_END, "end");
    wsRef.current = null;
    ports.last.write(null);
    setState("closed");
  };

  /** Eingabe ans Terminal-Ziel — Tastenleiste und Sticky-Pfad teilen diesen Weg. */
  const sendInput = (data: string) => {
    const ws = wsRef.current;
    if (data && ws && isSocketOpen(ws)) ws.send(JSON.stringify({ t: "i", d: data }));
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
    onReconnect();
    termRef.current.reset();
    dataDispRef.current?.dispose();
    dataDispRef.current = null;
    wsRef.current?.close();
    try {
      fitRef.current?.fit();
      const cols = termRef.current.cols;
      const rows = termRef.current.rows;
      const last = ports.last.read();
      const resume = last?.target === target ? last.session : undefined;
      const { ticket } = await ports.api.terminalTicket(target);
      const ws = ports.api.openStream(target, ticket, cols, rows, resume);
      wsRef.current = ws;
      ws.addEventListener("open", () => {
        setState("open");
        termRef.current?.focus();
      });
      ws.addEventListener("message", (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as { t: string; d?: string; m?: string; code?: number; id?: string };
          if (frame.t === "o" && frame.d) termRef.current?.write(frame.d);
          else if (frame.t === "s" && frame.id) ports.last.write({ target, session: frame.id });
          else if (frame.t === "e") {
            setError(frame.m ?? "Fehler");
            setState("error");
          } else if (frame.t === "x") {
            termRef.current?.writeln(`\r\n[exit ${frame.code ?? "?"}]`);
            ports.last.write(null);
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
        if (isUnbracketedBlock(data)) {
          onBlock(data);
          return;
        }
        // Sticky Ctrl/Alt (ADR-0087 Nachtrag 2026-11-28): der nächste einzelne
        // Buchstabe aus der Bildschirmtastatur wird kombiniert (\x03 für
        // Ctrl+C), alles andere geht unverändert durch — danach entwaffnen.
        const out = transformInput(data, stickyRef.current);
        clearSticky();
        if (isSocketOpen(ws)) ws.send(JSON.stringify({ t: "i", d: out.data }));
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
      const last = ports.last.read();
      if (document.visibilityState === "visible" && !wsRef.current && last) {
        setSelected(last.target);
        void connectRef.current(last.target);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return { state, sticky, toggleSticky, onSpecialKey, connect, connectRef, endSession };
}
