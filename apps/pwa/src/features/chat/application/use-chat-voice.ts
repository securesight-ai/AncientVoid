import { useEffect, useState } from "preact/hooks";
import { withTranscript } from "../domain/voice.ts";
import { tChat } from "../i18n.ts";
import type { ChatSpeechPort } from "./ports.ts";
import { useChatSpeech } from "./use-chat-speech.ts";

type SetDraft = (next: string | ((prev: string) => string)) => void;

/**
 * Das Mikrofon am Chat: Zuhören, der Satz für Text, der erst nach dem Absenden eintraf, und
 * das Ende der Aufnahme bei Chatwechsel. Der Text bleibt in der Eingabe — gesendet wird nur,
 * wenn jemand sendet.
 */
export function useChatVoice(
  speechPort: ChatSpeechPort,
  sessionId: string | null,
  draftRef: { current: string },
  setDraft: SetDraft,
) {
  /** Ehrlicher Hinweis, wenn Sprache erst nach dem Absenden eintraf — nichts geht verloren. */
  const [voiceNote, setVoiceNote] = useState("");
  const speech = useChatSpeech(speechPort, {
    onAppend: (text) => setDraft((prev) => withTranscript(prev, text)),
    onField: (text) => setDraft(text),
    base: () => draftRef.current,
    onLate: (text) => {
      setDraft((prev) => withTranscript(prev, text));
      setVoiceNote(tChat("chat.voice_late"));
    },
  });
  useEffect(() => {
    speech.stopListening();
    setVoiceNote("");
    // Absichtlich nur der Chat: das Zuhören gehört zu einem Gespräch, nicht zum Ansehen eines neuen.
  }, [sessionId]);
  return { speech, voiceNote };
}
