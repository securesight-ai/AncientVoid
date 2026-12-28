import { useEffect, useState } from "preact/hooks";
import type { ChatConversation, ChatConversationState } from "../application/conversation.ts";

/**
 * Chat-Fassade WP3 — der Zustand der Unterhaltung in der Fläche.
 *
 * Die Fläche zeichnet neu, wenn die Unterhaltung etwas meldet; sie holt sich keinen Zustand
 * selbst und pollt nicht. Beim Verlassen wird die Leitung geschlossen.
 */
export function useChatConversation(conversation: ChatConversation, sessionId: string | null): ChatConversationState {
  const [state, setState] = useState<ChatConversationState>(conversation.state());

  useEffect(() => {
    const unsubscribe = conversation.subscribe(setState);
    void conversation.start(sessionId);
    return () => {
      unsubscribe();
      conversation.close();
    };
  }, [conversation]);

  useEffect(() => {
    if (sessionId !== conversation.state().sessionId) void conversation.openSession(sessionId);
  }, [conversation, sessionId]);

  return state;
}
