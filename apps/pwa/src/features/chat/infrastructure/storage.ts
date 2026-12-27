import { DEFAULT_CHAT_STYLE, isChatStyle, type ChatStyle } from "../domain/start.ts";
import type { ChatDraftStore, ChatStyleStore } from "../application/ports.ts";

/**
 * Chat-Fassade WP2 — lokale Ablage für Entwurf und Antwortstil.
 *
 * Bewusst **nur** das: kein Sitzungsverlauf, keine Tokens, keine Antworten. Der Verlauf lebt
 * im Hub; dieses Gerät merkt sich nur, was ein Mensch gerade getippt und wie er geantwortet
 * haben möchte.
 */
const CHAT_DRAFT_KEY = "ancientvoid.chat.draft";
const CHAT_STYLE_KEY = "ancientvoid.chat.style";

function store(): Storage | null {
  return typeof localStorage === "object" ? localStorage : null;
}

export function createDraftStore(): ChatDraftStore {
  return {
    read(): string {
      return store()?.getItem(CHAT_DRAFT_KEY) ?? "";
    },
    write(text: string): void {
      const s = store();
      if (!s) return;
      if (text === "") s.removeItem(CHAT_DRAFT_KEY);
      else s.setItem(CHAT_DRAFT_KEY, text);
    },
  };
}

export function createChatStyleStore(): ChatStyleStore {
  return {
    get(): ChatStyle {
      const raw = store()?.getItem(CHAT_STYLE_KEY);
      return isChatStyle(raw) ? raw : DEFAULT_CHAT_STYLE;
    },
    set(style: ChatStyle): void {
      store()?.setItem(CHAT_STYLE_KEY, style);
    },
  };
}
