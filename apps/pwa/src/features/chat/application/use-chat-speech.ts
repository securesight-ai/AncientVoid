import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatListenHandle, ChatSpeechPort } from "./ports.ts";
import type { ChatSpeechIssue } from "../domain/voice.ts";

/**
 * Chat-Fassade WP4 — der Ablauf des Mikrofonknopfs.
 *
 * Erst die frische Auskunft (Gerät + Hub-Erkennung), dann die Aufnahme, dann der Text als
 * Rückruf in die Eingabe. Kein Auto-Send; ein Abbruch beim Verlassen nimmt nichts mit.
 */
export type ChatSpeechPhase = "idle" | "checking" | "listening" | "transcribing" | "error";

interface ChatSpeechView {
  phase: ChatSpeechPhase;
  issue: ChatSpeechIssue | null;
}

export interface ChatSpeechControl extends ChatSpeechView {
  /** Startet oder beendet die Aufnahme — je nach Phase. */
  toggle(): void;
}

export function useChatSpeech(speech: ChatSpeechPort, onText: (text: string) => void): ChatSpeechControl {
  const [view, setView] = useState<ChatSpeechView>({ phase: "idle", issue: null });
  const handle = useRef<ChatListenHandle | null>(null);
  const textRef = useRef(onText);
  useEffect(() => {
    textRef.current = onText;
  }, [onText]);
  useEffect(
    () => () => {
      handle.current?.cancel();
      handle.current = null;
    },
    [speech],
  );

  const toggle = (): void => {
    if (view.phase === "listening") {
      handle.current?.stop();
      return;
    }
    if (view.phase === "checking" || view.phase === "transcribing") return;
    setView({ phase: "checking", issue: null });
    void speech.capability().then((cap) => {
      if (!cap.recordable) {
        setView({ phase: "error", issue: "unsupported" });
        return;
      }
      if (!cap.available) {
        setView({ phase: "error", issue: "unavailable" });
        return;
      }
      handle.current = speech.listen((event) => {
        if (event.state === "listening") setView({ phase: "listening", issue: null });
        else if (event.state === "transcribing") setView({ phase: "transcribing", issue: null });
        else if (event.state === "text") {
          handle.current = null;
          setView({ phase: "idle", issue: null });
          textRef.current(event.text);
        } else {
          handle.current = null;
          setView({ phase: "error", issue: event.reason });
        }
      });
    });
  };
  return { ...view, toggle };
}
