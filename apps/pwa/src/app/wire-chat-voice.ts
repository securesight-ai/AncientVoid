/**
 * Chat-Fassade WP4 — Mikrofon, Vorlesen und Kopieren der Chat-Fläche.
 *
 * Die Ports sind absichtlich klein und dünn: Hören kommt aus der gemeinsamen Erkennung der
 * App (dieselbe Quelle wie das Diktat, ADR-0094), Vorlesen über die bestehende Hub-Route
 * `/api/tts`, Kopieren über den einen Clipboard-Weg der App (ADR-0090). Keine zweite Ablage,
 * kein zweites Mikrofon, keine feature-zu-feature-Kante — die Verdrahtung reicht die Kante durch.
 */
import { copyIntoShelf } from "./clipboard-copy.ts";
import {
  createBrowserVoicePort,
  createChatReadAloudPort,
  createChatSpeechPort,
  withDeviceVoice,
} from "../features/chat/index.ts";
import type { ChatClipboardPort, ChatDictationPort } from "../features/chat/application/ports.ts";
import type { Http } from "../shared/session/http.ts";

export function wireChatVoice(http: Http, dictation: ChatDictationPort): {
  speech: ReturnType<typeof createChatSpeechPort>;
  read: ReturnType<typeof createChatReadAloudPort>;
  clipboard: ChatClipboardPort;
} {
  return {
    speech: createChatSpeechPort({ dictation }),
    // Kein Sprachdienst am Hub heißt kein stummer Knopf: die Geräte-Stimme liest vor.
    read: withDeviceVoice(createChatReadAloudPort({ http }), createBrowserVoicePort()),
    clipboard: { copy: (text) => copyIntoShelf(text, "text") },
  };
}
