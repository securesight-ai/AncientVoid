import { useChatFrame } from "../application/frame-context.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";
import type { ComponentChildren, RefObject } from "preact";

/**
 * Chat-Fassade — der Rahmen der Fläche.
 *
 * Er trägt Kopf mit Marke und Werkzeugen, links die Verlaufsleiste, in der Mitte den
 * Gesprächsstrom, rechts den Einstellungs-Dialog und unten die Eingabe. Leiste und Dialog
 * sitzen **neben** dem Strom: wer weit unten gelesen hat, sieht sie trotzdem sofort.
 */
type ChatFrameProps = { children?: ComponentChildren; footer?: ComponentChildren; dock?: ComponentChildren; tools?: ComponentChildren; rail?: ComponentChildren; panel?: ComponentChildren; scrollRef?: RefObject<HTMLDivElement | null> };
export function ChatFrame({ children, footer, dock, tools, rail, panel, scrollRef }: ChatFrameProps) {
  const ports = useChatFrame();
  return (
    <div class="chat-shell">
      <header class="chat-top">
        <span class="chat-brand">
          <span class="brand-cube chat-brand-cube" aria-hidden="true" />
          <span class="chat-brand-name">{tChat("chat.brand")}</span>
          <span class="chat-brand-note">{tChat("chat.brand_note")}</span>
        </span>
        <span class="chat-tools">
          {tools}
          <button
            class="chat-surface-link"
            type="button"
            aria-label={tChat("chat.surface_classic")}
            title={tChat("chat.surface_classic")}
            onClick={() => ports.openClassic()}
          >
            <ChatIcon name="layers" />
            <span>{tChat("chat.surface_classic_short")}</span>
          </button>
        </span>
      </header>
      <div class="chat-body">
        {rail}
        <div class="chat-scroll" ref={scrollRef}>
          <div class="chat-main">{children}</div>
        </div>
        {panel}
      </div>
      {footer !== undefined && <div class="chat-footer">{dock}{footer}</div>}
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
