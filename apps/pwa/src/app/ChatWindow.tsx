import { useEffect, useState } from "preact/hooks";
import { ChatSurface } from "../features/chat/index.ts";
import { parseAppHash } from "./route.ts";

function sessionOfHash(): string | null {
  const route = parseAppHash(location.hash);
  return route.view === "chat" ? (route.sessionId ?? null) : null;
}

/**
 * Die Chat-Fläche im eigenen Fenster (Seitenleiste → Chat). Die Unterhaltung schreibt ihre Sitzung in den Hash
 * dieses Fensters (`#/chat/<id>`); das Fenster folgt ihm, damit Neuladen dieselbe Unterhaltung zeigt.
 */
export function ChatWindow() {
  const [sessionId, setSessionId] = useState(sessionOfHash);
  useEffect(() => {
    const follow = () => setSessionId(sessionOfHash());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return <ChatSurface sessionId={sessionId} />;
}
