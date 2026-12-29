import type { ChatFeature } from "../features/chat/index.ts";
import { ChatEntryIcon } from "./ChatEntryIcon.tsx";
import { useChatStatus } from "./ChatView.tsx";
import { tApp } from "./i18n.ts";
import { chatHash } from "./route.ts";

/**
 * Chat-Fassade: dieselbe Blase wie in der Übersichts-Kopfzeile, hier in einer Sitzung.
 * Der Sitzungsrahmen weiß nicht, was ein Chat ist; die App liefert die fertige Fläche.
 * Die Kachel steht hinter dem Token-Gate, daher gilt sie hier als angemeldet.
 */
export function SessionChatEntry({ feature }: { feature: ChatFeature }) {
  if (useChatStatus(feature.frame.profile, true) !== "an") return null;
  return (
    <button
      class="link-btn chat-entry-button session-chat-entry"
      type="button"
      onClick={() => {
        location.hash = chatHash();
      }}
      title={tApp("app.chat_hint")}
    >
      <ChatEntryIcon />
      <span class="sr-only">{tApp("app.chat")}</span>
    </button>
  );
}
