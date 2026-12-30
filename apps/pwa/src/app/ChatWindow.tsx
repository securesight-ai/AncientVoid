import { useEffect, useState } from "preact/hooks";
import { ChatSurface } from "../features/chat/index.ts";
import { parseAppHash } from "./route.ts";

function chatOfHash(): { sessionId: string | null; seq: number | null } {
  const route = parseAppHash(location.hash);
  return route.view === "chat" ? { sessionId: route.sessionId ?? null, seq: route.seq ?? null } : { sessionId: null, seq: null };
}

/**
 * Die Chat-Fläche im eigenen Fenster (Seitenleiste → Chat). Die Unterhaltung schreibt ihre Sitzung in den Hash
 * dieses Fensters (`#/chat/<id>`); das Fenster folgt ihm, damit Neuladen dieselbe Unterhaltung zeigt.
 */
export function ChatWindow() {
  const [chat, setChat] = useState(chatOfHash);
  useEffect(() => {
    const follow = () => setChat(chatOfHash());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return <ChatSurface {...chat} />;
}
