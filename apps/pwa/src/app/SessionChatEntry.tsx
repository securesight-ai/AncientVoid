import { useEffect, useState } from "preact/hooks";
import type { ChatFeature } from "../features/chat/index.ts";
import { chatHash } from "./route.ts";
import { ChatEntryIcon } from "./ChatEntryIcon.tsx";
import { tApp } from "./i18n.ts";
import { loadChatProfile } from "./wire-chat.ts";

/**
 * Chat-Fassade: dieselbe Blase wie in der Übersichts-Kopfzeile, hier in einer Sitzung.
 * Der Sitzungsrahmen weiß nicht, was ein Chat ist; die App liefert die fertige Fläche.
 */
export function SessionChatEntry({ feature }: { feature: ChatFeature }) {
  const [chatVorhanden, setChatVorhanden] = useState(false);
  useEffect(() => {
    let aktiv = true;
    void loadChatProfile(feature).then((profil) => {
      if (aktiv) setChatVorhanden(profil !== null);
    });
    return () => {
      aktiv = false;
    };
  }, [feature]);

  if (!chatVorhanden) return null;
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
