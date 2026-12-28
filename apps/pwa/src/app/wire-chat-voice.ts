/**
 * Chat-Fassade WP4 — Mikrofon, Vorlesen und Kopieren der Chat-Fläche.
 *
 * Die Ports sind absichtlich klein und dünn: Erkennung und Sprachausgabe laufen über die
 * bestehenden Hub-Routen (`/api/stt`, `/api/tts`), Kopieren über den einen Clipboard-Weg
 * der App (ADR-0090). Keine zweite Ablage, keine feature-zu-feature-Kante.
 */
import { copyIntoShelf } from "./clipboard-copy.ts";
import {
  createChatReadAloudPort,
  createChatSpeechPort,
} from "../features/chat/index.ts";
import type { ChatClipboardPort } from "../features/chat/application/ports.ts";
import type { Http } from "../shared/session/http.ts";

export function wireChatVoice(http: Http): {
  speech: ReturnType<typeof createChatSpeechPort>;
  read: ReturnType<typeof createChatReadAloudPort>;
  clipboard: ChatClipboardPort;
} {
  return {
    speech: createChatSpeechPort({ http }),
    read: createChatReadAloudPort({ http }),
    clipboard: { copy: (text) => copyIntoShelf(text, "text") },
  };
}
