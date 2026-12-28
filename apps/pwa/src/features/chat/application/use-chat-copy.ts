import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatClipboardPort } from "./ports.ts";

/** Chat-Fassade WP4 — Kopieren an der Antwort: kurz „Kopiert“, sonst ein ehrlicher Satz. */
interface ChatCopyView {
  copiedSeq: number | null;
  failedSeq: number | null;
}

export interface ChatCopyControl extends ChatCopyView {
  copy(seq: number, text: string): void;
}

export function useChatCopy(port: ChatClipboardPort): ChatCopyControl {
  const [view, setView] = useState<ChatCopyView>({ copiedSeq: null, failedSeq: null });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = (seq: number, text: string): void => {
    if (timer.current) clearTimeout(timer.current);
    void port.copy(text).then((ok) => {
      setView(ok ? { copiedSeq: seq, failedSeq: null } : { copiedSeq: null, failedSeq: seq });
      timer.current = setTimeout(() => setView({ copiedSeq: null, failedSeq: null }), ok ? 1800 : 4000);
    });
  };
  return { ...view, copy };
}
