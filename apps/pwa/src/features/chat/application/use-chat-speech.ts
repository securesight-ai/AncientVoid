import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatListenHandle, ChatSpeechPort } from "./ports.ts";
import { withDictation, type ChatSpeechIssue } from "../domain/voice.ts";

/**
 * Chat-Fassade WP4 — der Ablauf des Mikrofonknopfs.
 *
 * Erst die frische Auskunft (Gerät und Erkennung), dann das Zuhören: es bleibt an, bis der
 * Knopf noch einmal gedrückt wird, und der verstandene Text wächst dabei in die Eingabe.
 * Kein Auto-Send; ein Abbruch beim Verlassen nimmt nichts mit.
 */
export type ChatSpeechPhase = "idle" | "checking" | "listening" | "transcribing" | "error";

interface ChatSpeechView {
  phase: ChatSpeechPhase;
  issue: ChatSpeechIssue | null;
}

export interface ChatSpeechSinks {
  /** Ein abgeschlossener Text soll an die Eingabe angehängt werden. */
  onAppend(text: string): void;
  /** Die Eingabe soll genau diesen Stand zeigen — das mitlaufende Diktat setzt sie neu. */
  onField(text: string): void;
  /** Der Stand der Eingabe in dem Moment, in dem das Zuhören anfängt. */
  base(): string;
}

export interface ChatSpeechControl extends ChatSpeechView {
  /** Startet oder beendet die Aufnahme — je nach Phase. */
  toggle(): void;
}

export function useChatSpeech(speech: ChatSpeechPort, sinks: ChatSpeechSinks): ChatSpeechControl {
  const [view, setView] = useState<ChatSpeechView>({ phase: "idle", issue: null });
  const handle = useRef<ChatListenHandle | null>(null);
  const sinkRef = useRef(sinks);
  useEffect(() => {
    sinkRef.current = sinks;
  }, [sinks]);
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
      const base = sinkRef.current.base();
      let previewed = false;
      handle.current = speech.listen((event) => {
        if (event.state === "listening") setView({ phase: "listening", issue: null });
        else if (event.state === "transcribing") setView({ phase: "transcribing", issue: null });
        else if (event.state === "preview") {
          previewed = true;
          setView({ phase: "listening", issue: null });
          sinkRef.current.onField(withDictation(base, event.text));
        } else if (event.state === "text") {
          handle.current = null;
          setView({ phase: "idle", issue: null });
          sinkRef.current.onAppend(event.text);
        } else if (event.state === "ended") {
          handle.current = null;
          if (event.reason === "fatal" || event.reason === "no-source") {
            setView({ phase: "error", issue: event.reason === "no-source" ? "unavailable" : "failed" });
            return;
          }
          // Ohne ein einziges Wort: ehrlich sagen, dass nichts angekommen ist.
          const nothing = !event.heard && event.text.trim() === "" && !previewed;
          setView({ phase: "idle", issue: nothing ? "failed" : null });
          if (event.text.trim() !== "" && !previewed) sinkRef.current.onAppend(event.text);
        } else {
          handle.current = null;
          setView({ phase: "error", issue: event.reason });
        }
      });
    });
  };
  return { ...view, toggle };
}
