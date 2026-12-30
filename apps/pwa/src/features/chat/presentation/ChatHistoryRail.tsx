import { useRef, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import { useChatRemove } from "../application/use-chat-remove.ts";
import { isChatSortierung, sortiereVerlauf, type ChatHistoryRow } from "../domain/history.ts";
import { tChat } from "../i18n.ts";
import { shownAgo, shownAt } from "./moment.ts";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatSearchField, ChatSearchResults, type ChatSearchTarget } from "./ChatSearch.tsx";
import type { ChatSearchView } from "../application/use-chat-search.ts";

/**
 * Chat-Fassade — die Verlaufsleiste.
 *
 * Auf dem Desktop steht sie links neben dem Gespräch und ist standardmäßig offen; mit dem
 * Verlaufs-Knopf oben (oder hier) klappt sie zu. Auf dem Handy legt sie sich über die Fläche.
 * Gezeigt werden die Sitzungen **dieses Chat-Arbeitsplatzes** (Adapter + Projekt aus dem
 * Hub-Profil), neueste zuerst. Öffnen führt nach `#/chat/<id>`.
 *
 * Das ✕ sitzt in der Karte der Zeile. Daran verschwindet das Gespräch samt Verlauf. Ein Tipfen fragt nach
 * („Wirklich löschen?“), erst das zweite Tipfen löscht — kein verrutschtes Tipfen hebt ein
 * Gespräch auf. Die Nachfrage sitzt in der Zeile statt als Dialog über der Fläche, weil auf dem
 * Handy jeder Dialog die Eingabe verdeckt. Gelöscht wird nur, was der Mensch angetippt hat.
 *
 * Das Suchfeld steht immer oben (ADR-0191). Sobald es eine Antwort gibt, stehen die Treffer an der Stelle der Liste.
 * Die Reihenfolge wählt der Kopf: zuletzt geändert (Standard) oder zuletzt angelegt; das Gerät merkt sie sich (P0079).
 * Die Zeile nennt die Zeit, nach der sie steht; der Tooltip den Titel und beide Zeiten (P0080).
 */
export interface ChatHistoryRailProps {
  rows: ChatHistoryRow[];
  /** Die abgelegten Gespräche — eigens darunter, ausklappbar und ebenso löschbar. */
  archiv: ChatHistoryRow[];
  openSessionId: string | null;
  search: ChatSearchView;
  onOpen(sessionId: string): void;
  onOpenHit(target: ChatSearchTarget): void;
  onCollapse(): void;
}

export function ChatHistoryRail({ rows, archiv, openSessionId, search, onOpen, onOpenHit, onCollapse }: ChatHistoryRailProps) {
  const rail = useRef<HTMLElement | null>(null);
  const ports = useChatFrame();
  /** Die Zeile, deren Löschung nachgefragt wird; `null` = keine. */
  const [askId, setAskId] = useState<string | null>(null);
  /** Ob die abgelegten Gespräche aufgeklappt sind. */
  const [archivOffen, setArchivOffen] = useState(false);
  const [sortierung, setSortierung] = useState(() => ports.historySort.get());
  /** Das Gespräch, das gerade gelöscht wird, und der Weg dorthin (gewartet wird außerhalb). */
  const { removingId, remove } = useChatRemove(ports.conversation, (sessionId, ok) => {
    // War das gelöschte Gespräch offen, steht danach ein leeres bereit.
    if (ok && sessionId === openSessionId) ports.newChat();
  });

  /** Eine Liste von Gesprächszeilen — dieselbe Zeile für laufende und abgelegte Gespräche. */
  const Zeilen = (list: ChatHistoryRow[]) => (
    <ul class="chat-history">
      {sortiereVerlauf(list, sortierung).map((row) => (
        <li key={row.id} class={`chat-history-item${row.id === openSessionId ? " is-on" : ""}`}>
          <button
            class={`chat-history-row${row.id === openSessionId ? " is-on" : ""}`}
            type="button"
            data-nav
            title={tChat("chat.history_tip", { title: row.title, active: shownAt(row.activityAt), created: shownAt(row.createdAt) })}
            onClick={() => onOpen(row.id)}
          >
            <span class="chat-history-title">{row.title}</span>
            <span class="chat-history-meta">
              {removingId === row.id
                ? tChat("chat.history_delete_busy")
                : shownAgo(sortierung === "angelegt" ? row.createdAt : row.activityAt)}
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
  );

  const searching = search.answered || search.phase === "failed";
  /** Mit den Pfeiltasten durch die Zeilen; über der ersten liegt das Suchfeld. */
  const step = (by: 1 | -1): void => {
    const stops = [...(rail.current?.querySelectorAll<HTMLElement>("[data-nav]") ?? [])];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    (stops[at + by] ?? (by < 0 ? rail.current?.querySelector("input") : null))?.focus();
  };

  return (
    <aside
      class="chat-rail"
      aria-label={tChat("chat.history")}
      ref={rail}
      onKeyDown={(event) => {
        if (!(event.target as HTMLElement).matches("[data-nav]")) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          step(event.key === "ArrowDown" ? 1 : -1);
        } else if (event.key === "Escape" && search.answered) rail.current?.querySelector("input")?.focus();
      }}
    >
      <div class="chat-rail-head">
        <span class="chat-rail-label">{tChat("chat.history")}</span>
        <select
          class="chat-rail-sort"
          aria-label={tChat("chat.history_sort")}
          title={tChat("chat.history_sort")}
          value={sortierung}
          onChange={(event) => {
            const wahl = (event.target as HTMLSelectElement).value;
            if (!isChatSortierung(wahl)) return;
            ports.historySort.set(wahl);
            setSortierung(wahl);
          }}
        >
          <option value="geaendert">{tChat("chat.history_sort_changed")}</option>
          <option value="angelegt">{tChat("chat.history_sort_created")}</option>
        </select>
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
      {(rows.length > 0 || archiv.length > 0) && <ChatSearchField search={search} onDown={() => step(1)} />}
      {searching ? (
        <ChatSearchResults search={search} openSessionId={openSessionId} onOpen={onOpenHit} />
      ) : rows.length === 0 ? (
        <p class="chat-rail-empty">{tChat("chat.history_empty")}</p>
      ) : (
        Zeilen(rows)
      )}
      {!searching && archiv.length > 0 && (
        <div class="chat-rail-archiv">
          <button
            class="chat-rail-archiv-head"
            type="button"
            aria-expanded={archivOffen}
            onClick={() => setArchivOffen(!archivOffen)}
          >
            {tChat("chat.history_archived")} · {archiv.length}
          </button>
          {archivOffen && Zeilen(archiv)}
        </div>
      )}
    </aside>
  );
}
