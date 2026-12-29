import type { ChatFeature } from "../features/chat/index.ts";
import type { HeadItem } from "../features/session/application/frame.ts";
import { useChatStatus } from "./ChatView.tsx";
import { tApp } from "./i18n.ts";
import { chatHash } from "./route.ts";

/**
 * Chat-Fassade: der Weg in den einfachen Chat, im aufgeklappten Kopf einer Sitzung.
 * Der Sitzungsrahmen weiß nicht, was ein Chat ist; die App liefert die fertige Fläche.
 * Die Kachel steht hinter dem Token-Gate, daher gilt sie hier als angemeldet.
 */
export function SessionChatEntry({ feature, item }: { feature: ChatFeature; item: HeadItem }) {
  if (useChatStatus(feature.frame.profile, true) !== "an") return null;
  return <>{item(tApp("app.chat_simple"), () => { location.hash = chatHash(); })}</>;
}
