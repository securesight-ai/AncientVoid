import type { ChatSource } from "../domain/sources.ts";
import { tChat } from "../i18n.ts";

/**
 * Chat-Fassade WP4 — die Quellenliste.
 *
 * Quellen-Pills öffnen diese Schublade; jede Quelle bleibt der echte Link aus der Antwort.
 * Es wird kein Thema und keine Notiz erfunden — nur Linktext, Host und Adresse.
 */
export function ChatSourcesSheet({ sources, onClose }: { sources: ChatSource[]; onClose(): void }) {
  return (
    <section class="chat-sheet chat-sheet-sources" aria-label={tChat("chat.sources")}>
      <div class="chat-sheet-head">
        <span class="chat-sheet-label">{tChat("chat.sources")}</span>
        <button class="chat-sheet-close" type="button" onClick={() => onClose()}>
          ✕
        </button>
      </div>
      {sources.length === 0 ? (
        <p class="chat-sheet-empty">{tChat("chat.sources_empty")}</p>
      ) : (
        <ul class="chat-source-list">
          {sources.map((source) => (
            <li key={source.url} class="chat-source-row">
              <a class="chat-source-link" href={source.url} title={source.url} target="_blank" rel="noreferrer noopener">
                <span class="chat-source-title">{source.label}</span>
                <span class="chat-source-host">{source.host}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
