import { useState } from "preact/hooks";
import type { ChatConversation } from "./conversation.ts";

/**
 * Chat-Fassade — ein Gespräch aus dem Verlauf löschen.
 *
 * Der Wartenteil (die Antwort des Hubs abholen) wohnt hier und nicht in der Präsentation:
 * die Fläche zeigt nur an, was gerade gelöscht wird, und ruft keinen Zugang selbst
 * (Architektur-Regel N25). Der Hub entfernt eine Sitzung nicht, solange sie im Hintergrund
 * noch arbeitet — die Verlauf-Steueung schließt sie vorher, siehe `history-store.ts`.
 */
export function useChatRemove(
  conversation: ChatConversation,
  onRemoved: (sessionId: string, ok: boolean) => void,
): { removingId: string | null; remove: (sessionId: string) => void } {
  const [removingId, setRemovingId] = useState<string | null>(null);

  const remove = (sessionId: string): void => {
    setRemovingId(sessionId);
    void conversation
      .removeSession(sessionId)
      .then((ack) => onRemoved(sessionId, ack.ok))
      // Auch ein Netzwerkfehler darf nicht „wird gelöscht …" stehen lassen: der Knopf ist
      // wieder frei, und die Fläche meldet, dass nichts gelöscht wurde.
      .catch(() => onRemoved(sessionId, false))
      .finally(() => setRemovingId(null));
  };

  return { removingId, remove };
}
