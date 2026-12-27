import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import { CHAT_STYLES, CHAT_STYLE_KEYS, START_SUGGESTION_KEYS, type ChatStyle } from "../domain/start.ts";
import { tChat } from "../i18n.ts";

/**
 * Chat-Fassade WP2 — die Fläche selbst: große Eingabe, drei Vorschläge, Antwortlänge,
 * Marken-Kopf und der Weg zurück in die bisherige Oberfläche.
 *
 * Noch ohne Antworten: die Hub-Anbindung (Sitzung anlegen, mitsenden, Antwort zeigen) kommt
 * in den folgenden Arbeitspaketen. Die Fläche behauptet nichts — der Hinweis steht dort, wo
 * der Mensch sonst auf „Senden“ tippt.
 */
export function ChatSurface() {
  const ports = useChatFrame();
  const [draft, setDraft] = useState(() => ports.draft.read());
  const [style, setStyle] = useState<ChatStyle>(() => ports.style.get());

  useEffect(() => {
    ports.draft.write(draft);
  }, [draft]);

  const chooseStyle = (next: ChatStyle): void => {
    setStyle(next);
    ports.style.set(next);
  };

  return (
    <ChatFrame>
      <h1 class="chat-headline">{tChat("chat.headline")}</h1>
          <p class="chat-subline">{tChat("chat.subline")}</p>
          <div class="chat-suggestions">
            {START_SUGGESTION_KEYS.map((key) => (
              <button class="chat-suggestion" type="button" onClick={() => setDraft(tChat(key))}>{tChat(key)}</button>
            ))}
          </div>
          <div class="chat-composer">
            <textarea
              class="chat-input"
              rows={3}
              value={draft}
              placeholder={tChat("chat.input_placeholder")}
              onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
            />
            <div class="chat-composer-row">
              <span class="chat-hint">{tChat("chat.not_ready")}</span>
              <button class="chat-send" type="button" disabled>{tChat("chat.send")}</button>
            </div>
          </div>
          <div class="chat-styles" role="group" aria-label={tChat("chat.style_label")}>
            <span class="chat-styles-label">{tChat("chat.style_label")}</span>
            {CHAT_STYLES.map((option) => (
              <button
                class={`chat-style${option === style ? " is-on" : ""}`}
                type="button"
                aria-pressed={option === style}
                onClick={() => chooseStyle(option)}
              >
                {tChat(CHAT_STYLE_KEYS[option])}
              </button>
            ))}
          </div>
    </ChatFrame>
  );
}

/** Kopf und Fläche — die gemeinsame Hülle von Chat und Hinweis. */
function ChatFrame({ children }: { children?: ComponentChildren }) {
  const ports = useChatFrame();
  return (
    <div class="chat-shell">
      <header class="chat-top">
        <span class="chat-brand">
          <span class="chat-brand-logo" aria-hidden="true" />
          <span class="chat-brand-name">{tChat("chat.brand")}</span>
          <span class="chat-brand-note">{tChat("chat.brand_note")}</span>
        </span>
        <button class="chat-surface-link" type="button" onClick={() => ports.openClassic()}>
          <span class="chat-link-full">{tChat("chat.surface_classic")}</span>
          <span class="chat-link-short">{tChat("chat.surface_classic_short")}</span>
        </button>
      </header>
      <div class="chat-scroll">
        <div class="chat-main">{children}</div>
      </div>
    </div>
  );
}

/**
 * Dieselbe Fläche ohne Inhalt: während das Chat-Profil lädt, und für einen Hub, der keinen
 * Chat anbietet. Der Weg zurück ist sichtbar — niemand sitzt auf einer Sackgasse.
 */
export function ChatNotice({ message }: { message: string }) {
  return (
    <ChatFrame>
      <p class="chat-notice">{message}</p>
    </ChatFrame>
  );
}
