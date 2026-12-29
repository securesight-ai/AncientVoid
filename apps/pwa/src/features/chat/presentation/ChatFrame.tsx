import type { ComponentChildren, RefObject } from "preact";
import { useChatFrame } from "../application/frame-context.ts";
import { tChat } from "../i18n.ts";

/**
 * Chat-Fassade — der Rahmen der Fläche: oben der gemeinsame Kopf, links die Verlaufsleiste, in der Mitte das Gespräch, rechts
 * der Einstellungs-Dialog und unten die Eingabe. Leiste und Dialog sitzen **neben** dem Strom: Wer weit unten gelesen hat,
 * sieht sie trotzdem sofort.
 */
type ChatFrameProps = { children?: ComponentChildren; footer?: ComponentChildren; head: ComponentChildren; rail?: ComponentChildren; panel?: ComponentChildren; scrollRef?: RefObject<HTMLDivElement | null> };
export function ChatFrame({ children, footer, head, rail, panel, scrollRef }: ChatFrameProps) {
  return (
    <div class="chat-shell">
      {head}
      <div class="chat-body">
        {rail}
        <div class="chat-scroll" ref={scrollRef}>
          <div class="chat-main">{children}</div>
        </div>
        {panel}
      </div>
      {footer !== undefined && <div class="chat-footer">{footer}</div>}
    </div>
  );
}

const noop = (): void => undefined;

/**
 * Dieselbe Fläche ohne Inhalt: während das Chat-Profil lädt, und für einen Hub, der keinen
 * Chat anbietet. Der Weg zurück ist sichtbar — niemand sitzt auf einer Sackgasse.
 */
export function ChatNotice({ message }: { message: string }) {
  const ports = useChatFrame();
  const { Bar } = ports.head;
  return (
    <ChatFrame
      head={
        <Bar state="quiet" percent={null} mark={<span class="brand-cube" aria-hidden="true" />} title={tChat("chat.brand")} live={message} open={false} onOpen={noop} lead={null}
          views={<span class="head-tools"><button type="button" data-testid="chat-classic" onClick={() => ports.openClassic()}>{tChat("chat.head_classic")}</button></span>}>
          {null}
        </Bar>
      }
    >
      <p class="chat-notice">{message}</p>
    </ChatFrame>
  );
}
