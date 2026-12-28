import { useEffect, useState } from "preact/hooks";
import { ChatNotice, ChatSurface, type ChatFeature } from "../features/chat/index.ts";
import { tChat } from "../features/chat/i18n.ts";
import { chatHash } from "./route.ts";
import { loadChatProfile, rememberClassicHash } from "./wire-chat.ts";

/**
 * Chat-Fassade WP2 — der Anteil der App-Hülle an der Chat-Fläche.
 *
 * Aus `main.tsx` ausgelagert (Größenlimit der Datei, und der Chat ist dort nur ein Zweig
 * unter vielen): hier lebt der einzige Zustand, den die Hülle braucht — weiß der Hub einen
 * Chat an? — und die Entscheidung, was die Adresse `#/chat` zeigt.
 */
export type ChatStatus = "unbekannt" | "an" | "aus";

/**
 * Der Chat-Anteil der Hülle in einem Hook: Profil erst, wenn der Hub angemeldet ist (`ready`),
 * die Rückkehr-Adresse (jede Adresse außerhalb des Chats) und der Umschalter. `route` dient nur als Auslöser.
 */
export function useChatSurface(feature: ChatFeature, route: { view: string }, ready: boolean): { chatStatus: ChatStatus; chatEntry: { onOpen: () => void } | null } {
  const [status, setStatus] = useState<ChatStatus>("unbekannt");
  useEffect(() => {
    if (!ready) return;
    let active = true;
    // Nach dem Token-Gate muss das Profil neu laden; vorher wäre 401 fälschlich „kein Chat“.
    void loadChatProfile(feature).then((profile) => { if (active) setStatus(profile === null ? "aus" : "an"); });
    return () => { active = false; };
  }, [ready]);
  useEffect(() => {
    rememberClassicHash(location.hash);
  }, [route]);
  const chatEntry = status === "an" ? { onOpen: () => { location.hash = chatHash(); } } : null;
  return { chatStatus: status, chatEntry };
}

/** Was `#/chat` zeigt: die Fläche, der Hinweis während das Profil lädt, oder der Hinweis ohne Chat. */
export function ChatView({ status, sessionId }: { status: ChatStatus; sessionId: string | null }) {
  if (status === "an") return <ChatSurface sessionId={sessionId} />;
  // Ohne Chat zeigt dieselbe Fläche einen ehrlichen Hinweis statt einer leeren Eingabe —
  // und der Kopf bleibt der Weg zurück in die klassische Oberfläche.
  return <ChatNotice message={tChat(status === "aus" ? "chat.off" : "chat.loading")} />;
}
