import { DEFAULT_CHAT_STYLE, isChatStyle, type ChatStyle } from "../domain/start.ts";
import { isChatSortierung, type ChatSortierung } from "../domain/history.ts";
import type { ChatDraftStore, ChatSettingsStore, ChatSettingsView, ChatSortStore, ChatStyleStore } from "../application/ports.ts";

/**
 * Chat-Fassade WP2 — lokale Ablage für Entwurf und Antwortstil.
 *
 * Bewusst **nur** das: kein Sitzungsverlauf, keine Tokens, keine Antworten. Der Verlauf lebt
 * im Hub; dieses Gerät merkt sich nur, was ein Mensch gerade getippt, wie er geantwortet
 * haben möchte und in welcher Reihenfolge er den Verlauf sieht.
 */
const CHAT_DRAFT_KEY = "ancientvoid.chat.draft";
const CHAT_STYLE_KEY = "ancientvoid.chat.style";
const CHAT_SETTINGS_KEY = "ancientvoid.chat.settings";
const CHAT_SORT_KEY = "ancientvoid.chat.historySort";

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

export function createChatSettingsStore(): ChatSettingsStore {
  const readValue = (): ChatSettingsView => {
    const raw = store()?.getItem(CHAT_SETTINGS_KEY);
    if (!raw) return { model: null, permissionMode: null };
    try {
      const parsed = JSON.parse(raw) as Partial<ChatSettingsView>;
      return {
        model: typeof parsed.model === "string" && parsed.model !== "" ? parsed.model : null,
        permissionMode: typeof parsed.permissionMode === "string" && parsed.permissionMode !== "" ? parsed.permissionMode : null,
      };
    } catch {
      return { model: null, permissionMode: null };
    }
  };
  return {
    get: readValue,
    set(patch: Partial<ChatSettingsView>): void {
      const next = { ...readValue(), ...patch };
      const s = store();
      if (!s) return;
      if (next.model === null && next.permissionMode === null) s.removeItem(CHAT_SETTINGS_KEY);
      else s.setItem(CHAT_SETTINGS_KEY, JSON.stringify(next));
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

/** Die Reihenfolge des Verlaufs; ohne Wahl „Zuletzt geändert“, und nur der abweichende Wert wird gespeichert. */
export function createChatSortStore(): ChatSortStore {
  return {
    get(): ChatSortierung {
      const raw = store()?.getItem(CHAT_SORT_KEY);
      return isChatSortierung(raw) ? raw : "geaendert";
    },
    set(sortierung: ChatSortierung): void {
      const s = store();
      if (!s) return;
      if (sortierung === "geaendert") s.removeItem(CHAT_SORT_KEY);
      else s.setItem(CHAT_SORT_KEY, sortierung);
    },
  };
}
