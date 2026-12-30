import { useEffect, useRef, useState } from "preact/hooks";
import type { ChatListenHandle, ChatSpeechPort } from "./ports.ts";
import { withDictation, type ChatSpeechIssue } from "../domain/voice.ts";

/**
 * Chat-Fassade WP4 — der Ablauf des Mikrofonknopfs.
 *
 * Erst die frische Auskunft (Gerät und Erkennung), dann das Zuhören: es bleibt an, bis der
 * Knopf noch einmal gedrückt wird, und der verstandene Text wächst dabei in die Eingabe.
 * Kein Auto-Send; ein Abbruch beim Verlassen nimmt nichts mit.
 *
 * Absenden beendet die Aufnahme immer. Was dann noch fehlt, hat eine feste Frist; was später
 * ankommt, liegt danach in der Eingabe und wird nie von selbst gesendet.
 */
export type ChatSpeechPhase = "idle" | "checking" | "listening" | "transcribing" | "error";

/** Wie lange eine Aufnahme nach dem Absenden noch auf die letzten Worte warten darf. */
export const SEND_GRACE_MS = 2000;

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
  /** Text, der erst nach dem Absenden eintraf — zurück in die Eingabe, nie automatisch gesendet. */
  onLate(text: string): void;
  /** Ein gesprochenes Stück ist fertig (ADR-0195: davon hängt der Hinweis zur Erkennung ab). */
  onSpoken?(): void;
}

export interface ChatSpeechControl extends ChatSpeechView {
  /** Startet oder beendet die Aufnahme — je nach Phase. */
  toggle(): void;
  /**
   * Beendet die Aufnahme für ein Absenden und liefert den Feldtext, der gesendet werden soll —
   * höchstens `graceMs` lang gewartet, danach der beste bekannte Stand. Leere Rückgabe heißt:
   * es hat sich gegenüber der Eingabe nichts geändert.
   */
  finishForSend(graceMs?: number): Promise<string>;
  /** Beendet die Aufnahme ohne zu senden — Chatwechsel, neuer Chat, Folgefrage. */
  stopListening(): void;
}

export function useChatSpeech(speech: ChatSpeechPort, sinks: ChatSpeechSinks): ChatSpeechControl {
  const [view, setView] = useState<ChatSpeechView>({ phase: "idle", issue: null });
  // Die Phase aus dem State ist im selben Augenblick noch alt — ohne diesen Ref startet ein
  // zweiter Druck während der Geräteprüfung eine zweite Aufnahme.
  const phase = useRef<ChatSpeechPhase>("idle");
  const handle = useRef<ChatListenHandle | null>(null);
  const sinkRef = useRef(sinks);
  /** Der beste bekannte Verständigungsstand — Vorschau oder endgültiger Text. */
  const heard = useRef("");
  /** Wartet auf den endgültigen Stand, damit das Absenden ihn sofort verwenden kann. */
  const handoff = useRef<((field: string) => void) | null>(null);
  /** Die Aufnahme ist zugunsten eines Absendens beendet; Späteres geht in die Eingabe zurück. */
  const handedOff = useRef(false);
  /** Stoppen noch vor der Quellenwahl: die Aufnahme darf gar nicht erst anfangen. */
  const stopBeforeStart = useRef(false);
  /** Setzt die Phase sofort — für die Knöpfe und für das Absenden im selben Zug. */
  const zeigen = (naechste: ChatSpeechPhase, issue: ChatSpeechIssue | null = null): void => {
    phase.current = naechste;
    setView({ phase: naechste, issue });
  };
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

  /** Wohin ein verstandener Text gehört: an die Absendung, in die Eingabe oder als Späteres. */
  const finish = (text: string, base: string, previewed: boolean): void => {
    if (text.trim() !== "") sinkRef.current.onSpoken?.();
    const offen = handoff.current;
    if (offen !== null) {
      handoff.current = null;
      offen(withDictation(base, text));
      return;
    }
    if (handedOff.current) {
      if (text.trim() !== "") sinkRef.current.onLate(text);
      return;
    }
    if (text.trim() !== "" && !previewed) sinkRef.current.onAppend(text);
  };

  const toggle = (): void => {
    if (phase.current === "listening") {
      handle.current?.stop();
      return;
    }
    if (phase.current === "checking" || phase.current === "transcribing") return;
    handedOff.current = false;
    stopBeforeStart.current = false;
    heard.current = "";
    zeigen("checking");
    void speech.capability().then((cap) => {
      if (stopBeforeStart.current) {
        stopBeforeStart.current = false;
        zeigen("idle");
        return;
      }
      if (!cap.recordable) {
        zeigen("error", "unsupported");
        return;
      }
      if (!cap.available) {
        zeigen("error", "unavailable");
        return;
      }
      const base = sinkRef.current.base();
      let previewed = false;
      handle.current = speech.listen((event) => {
        if (event.state === "listening") zeigen("listening");
        else if (event.state === "transcribing") zeigen("transcribing");
        else if (event.state === "preview") {
          previewed = true;
          heard.current = event.text;
          zeigen("listening");
          if (!handedOff.current) sinkRef.current.onField(withDictation(base, event.text));
        } else if (event.state === "text") {
          handle.current = null;
          zeigen("idle");
          heard.current = event.text;
          finish(event.text, base, previewed);
        } else if (event.state === "ended") {
          handle.current = null;
          if (event.reason === "fatal" || event.reason === "no-source") {
            zeigen("error", event.reason === "no-source" ? "unavailable" : "failed");
            return;
          }
          // Ohne ein einziges Wort: ehrlich sagen, dass nichts angekommen ist.
          const nothing = !event.heard && event.text.trim() === "" && !previewed;
          zeigen("idle", nothing ? "failed" : null);
          heard.current = event.text.trim() === "" ? heard.current : event.text;
          finish(event.text, base, previewed);
        } else {
          handle.current = null;
          zeigen("error", event.reason);
        }
      });
    });
  };

  const finishForSend = (graceMs = SEND_GRACE_MS): Promise<string> => {
    if (phase.current === "checking") {
      stopBeforeStart.current = true;
      return Promise.resolve("");
    }
    if (handle.current === null) return Promise.resolve("");
    const base = sinkRef.current.base();
    handedOff.current = true;
    handle.current.stop();
    return new Promise((resolve) => {
      let offen = true;
      const done = (field: string): void => {
        if (!offen) return;
        offen = false;
        handoff.current = null;
        resolve(field);
      };
      handoff.current = done;
      setTimeout(() => done(withDictation(base, heard.current)), graceMs);
    });
  };

  const stopListening = (): void => {
    if (handle.current === null) return;
    handedOff.current = false;
    handle.current.stop();
  };

  return { ...view, toggle, finishForSend, stopListening };
}
