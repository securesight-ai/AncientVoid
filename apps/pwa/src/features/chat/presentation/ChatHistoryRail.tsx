import { useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import type { ChatHistoryRow } from "../domain/history.ts";
import { tChat } from "../i18n.ts";
import { shownAgo } from "./moment.ts";
import { ChatIcon } from "./ChatIcon.tsx";

/**
 * Chat-Fassade — die Verlaufsleiste.
 *
 * Auf dem Desktop steht sie links neben dem Gespräch und ist standardmäßig offen; mit dem
 * Verlaufs-Knopf oben (oder hier) klappt sie zu. Auf dem Handy legt sie sich über die Fläche.
 * Gezeigt werden die Sitzungen **dieses Chat-Arbeitsplatzes** (Adapter + Projekt aus dem
 * Hub-Profil), neueste zuerst. Öffnen führt nach `#/chat/<id>`.
 *
 * Am ✕ einer Zeile verschwindet das Gespräch samt Verlauf. Ein Tipfen fragt nach
 * („Wirklich löschen?“), erst das zweite Tipfen löscht — kein verrutschtes Tipfen hebt ein
 * Gespräch auf. Die Nachfrage sitzt in der Zeile statt als Dialog über der Fläche, weil auf dem
 * Handy jeder Dialog die Eingabe verdeckt. Gelöscht wird nur, was der Mensch angetippt hat.
 */
export interface ChatHistoryRailProps {
  rows: ChatHistoryRow[];
  openSessionId: string | null;
  onOpen(sessionId: string): void;
  onCollapse(): void;
}

export function ChatHistoryRail({ rows, openSessionId, onOpen, onCollapse }: ChatHistoryRailProps) {
  const ports = useChatFrame();
  /** Die Zeile, deren Löschung nachgefragt wird; `null` = keine. */
  const [askId, setAskId] = useState<string | null>(null);
  /** Das Gespräch, das gerade gelöscht wird — die Zeile sagt es, statt still zu verschwinden. */
  const [removingId, setRemovingId] = useState<string | null>(null);

  const remove = (sessionId: string): void => {
    setRemovingId(sessionId);
    void ports.conversation.removeSession(sessionId).then((ack) => {
      setRemovingId(null);
      // War das gelöschte Gespräch offen, steht danach ein leeres bereit.
      if (ack.ok && sessionId === openSessionId) ports.newChat();
    });
  };

  return (
    <aside class="chat-rail" aria-label={tChat("chat.history")}>
      <div class="chat-rail-head">
        <span class="chat-rail-label">{tChat("chat.history")}</span>
        <button
          class="chat-rail-collapse"
          type="button"
          aria-label={tChat("chat.history_collapse")}
          title={tChat("chat.history_collapse")}
          onClick={onCollapse}
        >
          <ChatIcon name="chevronLeft" />
        </button>
      </div>
      {rows.length === 0 ? (
        <p class="chat-rail-empty">{tChat("chat.history_empty")}</p>
      ) : (
        <ul class="chat-history">
          {rows.map((row) => (
            <li key={row.id} class="chat-history-item">
              <button
                class={`chat-history-row${row.id === openSessionId ? " is-on" : ""}`}
                type="button"
                onClick={() => onOpen(row.id)}
              >
                <span class="chat-history-title">{row.title}</span>
                <span class="chat-history-meta">
                  {removingId === row.id ? tChat("chat.history_delete_busy") : shownAgo(row.updatedAt)}
                </span>
              </button>
              {askId === row.id ? (
                <span class="chat-history-confirm">
                  <span class="chat-history-ask">{tChat("chat.history_delete_ask")}</span>
                  <span class="chat-history-actions">
                    <button class="chat-history-yes" type="button" onClick={() => {
                      setAskId(null);
                      remove(row.id);
                    }}>
                      {tChat("chat.history_delete_yes")}
                    </button>
                    <button class="chat-history-no" type="button" onClick={() => setAskId(null)}>
                      {tChat("chat.history_delete_no")}
                    </button>
                  </span>
                </span>
              ) : (
                <button
                  class="chat-history-delete"
                  type="button"
                  aria-label={tChat("chat.history_delete")}
                  title={tChat("chat.history_delete")}
                  onClick={() => setAskId(row.id)}
                >
                  <ChatIcon name="close" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
