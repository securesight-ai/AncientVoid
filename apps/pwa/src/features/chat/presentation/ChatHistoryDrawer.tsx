import type { ChatHistoryRow } from "../domain/history.ts";
import { tChat } from "../i18n.ts";
import { shownAgo } from "./moment.ts";

/**
 * Chat-Fassade WP4 — die Verlaufsschublade.
 *
 * Gezeigt werden die Sitzungen **dieses Chat-Arbeitsplatzes** (Adapter + Projekt aus dem
 * Hub-Profil), neueste zuerst. Öffnen führt auf `#/chat/<id>`; nichts wird gelöscht oder
 * ausgeblendet — in der klassischen Oberfläche bleibt dieselbe Sitzung sichtbar.
 */
export interface ChatHistoryDrawerProps {
  rows: ChatHistoryRow[];
  openSessionId: string | null;
  onOpen(sessionId: string): void;
  onClose(): void;
}

export function ChatHistoryDrawer({ rows, openSessionId, onOpen, onClose }: ChatHistoryDrawerProps) {
  return (
    <section class="chat-sheet chat-sheet-history" aria-label={tChat("chat.history")}>
      <div class="chat-sheet-head">
        <span class="chat-sheet-label">{tChat("chat.history")}</span>
        <button class="chat-sheet-close" type="button" onClick={() => onClose()}>
          ✕
        </button>
      </div>
      {rows.length === 0 ? (
        <p class="chat-sheet-empty">{tChat("chat.history_empty")}</p>
      ) : (
        <ul class="chat-history">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                class={`chat-history-row${row.id === openSessionId ? " is-on" : ""}`}
                type="button"
                onClick={() => onOpen(row.id)}
              >
                <span class="chat-history-title">{row.title}</span>
                <span class="chat-history-meta">{shownAgo(row.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
