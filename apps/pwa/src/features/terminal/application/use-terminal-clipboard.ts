import { useEffect, useRef, useState } from "preact/hooks";
import type { Terminal } from "@xterm/xterm";
import { useTerminalFrame } from "./frame-context.ts";
import type { TerminalStream } from "./ports.ts";
import { cleanPaste, lineCount, PASTE_MAX_CHARS } from "../domain/paste.ts";
import { isSocketOpen } from "../domain/terminal-socket.ts";
import { tTerminal } from "../i18n.ts";

interface Args {
  termRef: { current: Terminal | null };
  wsRef: { current: TerminalStream | null };
  setError: (error: string | null) => void;
  leaveSelectMode: () => void;
}

/** Mehrzeiliger Text, der auf Bestätigung wartet; `stream` ist die Verbindung, für die er gedacht war. */
interface PendingPaste {
  text: string;
  stream: TerminalStream | null;
}

const COPIED_MS = 2_000;

/** Einfügen mit Prüfung (T128.5) und Kopieren mit bestätigtem Ergebnis (T128.4); Fehler gehen an `setError`. */
export function useTerminalClipboard({ termRef, wsRef, setError, leaveSelectMode }: Args) {
  const ports = useTerminalFrame();
  const [pending, setPending] = useState<PendingPaste | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Der eine Weg für fremden Text: eine Zeile direkt, mehrere erst nach Bestätigung. */
  const offer = (raw: string) => {
    if (raw.length > PASTE_MAX_CHARS) {
      setError(tTerminal("terminal.paste_too_long", { max: PASTE_MAX_CHARS }));
      return;
    }
    const text = cleanPaste(raw);
    if (!text) return;
    setError(null);
    if (lineCount(text) > 1) setPending({ text, stream: wsRef.current });
    else termRef.current?.paste(text);
  };

  const paste = () => {
    const read = ports.clipboard.read;
    if (!termRef.current || !read) {
      setError(tTerminal("terminal.clipboard_unsupported"));
      return;
    }
    read().then(offer, () => setError(tTerminal("terminal.clipboard_denied")));
  };

  /** Dieselbe offene Verbindung wie beim Einfügen? Sonst geht nichts hinaus. */
  const targetHolds = () => {
    const ws = wsRef.current;
    return pending !== null && ws !== null && ws === pending.stream && isSocketOpen(ws);
  };
  /** Ohne Einfügeklammer führte die Shell jede Zeile sofort aus. */
  const canSend = () =>
    targetHolds() && cleanPaste(pending!.text) !== "" &&
    (lineCount(cleanPaste(pending!.text)) === 1 || termRef.current?.modes.bracketedPasteMode === true);

  const confirmPaste = () => {
    if (!pending || !canSend()) return;
    termRef.current?.paste(cleanPaste(pending.text));
    setPending(null);
  };

  const copyText = async (text: string): Promise<boolean> => {
    setError(null);
    const ok = await ports.clipboard.copy(text);
    clearTimeout(timer.current);
    setCopied(ok);
    if (ok) timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    else setError(tTerminal("terminal.copy_failed"));
    return ok;
  };

  const copy = async () => {
    const selection = termRef.current?.getSelection() ?? "";
    if (!selection) {
      setError(tTerminal("terminal.copy_empty"));
      return;
    }
    if (await copyText(selection)) leaveSelectMode();
  };

  return {
    paste,
    offer,
    copy,
    copyText,
    copied,
    pending: pending && {
      text: pending.text,
      edit: (text: string) => setPending({ ...pending, text }),
      cancel: () => setPending(null),
      confirm: confirmPaste,
      /** Neue Verbindung ausdrücklich als Ziel übernehmen. */
      retarget: () => setPending({ ...pending, stream: wsRef.current }),
      targetHolds,
      canSend,
      bracketed: () => termRef.current?.modes.bracketedPasteMode === true,
    },
  };
}

export type PasteReview = NonNullable<ReturnType<typeof useTerminalClipboard>["pending"]>;
