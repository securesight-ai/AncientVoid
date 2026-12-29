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
 * Hub-Profil), neueste zuerst. Öffnen führt nach `#/chat/<id>`; nichts wird gelöscht.
 */
export interface ChatHistoryRailProps {
  rows: ChatHistoryRow[];
  openSessionId: string | null;
  onOpen(sessionId: string): void;
  onCollapse(): void;
}

export function ChatHistoryRail({ rows, openSessionId, onOpen, onCollapse }: ChatHistoryRailProps) {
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
    </aside>
  );
}
