import type { ConversationHit } from "@ancientvoid/contracts";
import type { ChatSearchView } from "../application/use-chat-search.ts";
import { foundWords, snippetPieces } from "../domain/spot.ts";
import { tChat, tChatDynamic } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";
import { shownAgo, shownPeriod } from "./moment.ts";

/** Wohin ein Tipp auf einen Treffer führt; ohne `seq` an das Ende des Gesprächs. */
export interface ChatSearchTarget {
  sessionId: string;
  seq: number | null;
  words: readonly string[];
}

/** Ein Ausschnitt mit hervorgehobenen Fundwörtern. Der Text kommt aus Gesprächen und wird nie als HTML gesetzt. */
function Marked({ text }: { text: string }) {
  return <>{snippetPieces(text).map((piece) => (piece.hit ? <mark class="chat-find-mark">{piece.text}</mark> : piece.text))}</>;
}

/** Das Feld über dem Verlauf, darunter das, was als Zeitangabe verstanden wurde. */
export function ChatSearchField({ search, onDown }: { search: ChatSearchView; onDown: () => void }) {
  return (
    <div class="chat-find" role="search">
      <div class="chat-find-box">
        <ChatIcon name="search" />
        <input
          class="chat-find-input"
          type="text"
          inputMode="search"
          enterkeyhint="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          aria-label={tChat("chat.search")}
          placeholder={tChat("chat.search")}
          maxLength={400}
          value={search.text}
          onInput={(event) => search.type(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.isComposing) return;
            if (event.key === "Escape" && search.text !== "") {
              event.stopPropagation();
              search.type("");
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              onDown();
            } else if (event.key === "Enter") {
              search.now();
              // Am Handy verdeckt die Tastatur sonst die Treffer; am PC geht es mit den Pfeiltasten weiter.
              if (window.matchMedia("(pointer: coarse)").matches) event.currentTarget.blur();
              else onDown();
            }
          }}
        />
        {search.text !== "" && (
          <button
            class="chat-find-clear"
            type="button"
            aria-label={tChat("chat.search_clear")}
            title={tChat("chat.search_clear")}
            onClick={(event) => {
              search.type("");
              event.currentTarget.parentElement?.querySelector("input")?.focus();
            }}
          >
            <ChatIcon name="close" />
          </button>
        )}
      </div>
      {search.period !== null && (
        <button class="chat-find-period" type="button" aria-label={tChat("chat.search_period_drop", { period: search.period.phrase })} title={tChat("chat.search_period_drop", { period: search.period.phrase })} onClick={search.dropPeriod}>
          <span>{shownPeriod(search.period.from, search.period.to)}</span>
          <ChatIcon name="close" />
        </button>
      )}
    </div>
  );
}

function Hit({ hit, open, onOpen }: { hit: ConversationHit; open: boolean; onOpen: (target: ChatSearchTarget) => void }) {
  const first = hit.spots[0];
  const words = hit.spots.flatMap((spot) => foundWords(spot.snippet));
  return (
    <li class={`chat-find-hit${open ? " is-on" : ""}`}>
      <button class="chat-find-title" type="button" data-nav onClick={() => onOpen({ sessionId: hit.sessionId, seq: first?.seq ?? null, words })}>
        <span class="chat-find-name">{hit.title === "" ? tChat("chat.thread") : <Marked text={hit.title} />}</span>
        <span class="chat-find-meta">
          {shownAgo(first?.ts ?? hit.updatedAt)}
          {hit.archived && ` · ${tChat("chat.search_archived")}`}
          {hit.spots.length > 1 && hit.count > hit.spots.length && ` · ${tChatDynamic("chat.search_spots", { count: hit.count })}`}
        </span>
      </button>
      {hit.spots.map((spot) => (
        <button key={spot.seq} class="chat-find-spot" type="button" data-nav onClick={() => onOpen({ sessionId: hit.sessionId, seq: spot.seq, words: foundWords(spot.snippet) })}>
          <span class="chat-find-who">{tChat(spot.role === "question" ? "chat.search_you" : "chat.search_reply")}</span> <Marked text={spot.snippet} />
        </button>
      ))}
    </li>
  );
}

/** Die Treffer an der Stelle des Verlaufs: erst die klaren, darunter, was passen könnte. */
export function ChatSearchResults({ search, openSessionId, onOpen }: { search: ChatSearchView; openSessionId: string | null; onOpen: (target: ChatSearchTarget) => void }) {
  if (search.phase === "failed") {
    return (
      <div class="chat-find-note" role="status">
        <p>{tChat("chat.search_failed")}</p>
        <button class="chat-find-more" type="button" onClick={search.now}>{tChat("chat.search_retry")}</button>
      </div>
    );
  }
  const { sure, maybe, meaning } = search;
  const count = sure.length + maybe.length;
  const list = (hits: readonly ConversationHit[]) => (
    <ul class="chat-find-list">
      {hits.map((hit) => <Hit key={hit.sessionId} hit={hit} open={hit.sessionId === openSessionId} onOpen={onOpen} />)}
    </ul>
  );
  return (
    <div class="chat-find-results" aria-busy={search.phase === "searching"}>
      <p class="chat-find-count" role="status">
        {count > 0 ? tChatDynamic("chat.search_count", { count }) : meaning === "searching" ? tChat("chat.search_meaning_busy") : tChat("chat.search_none")}
      </p>
      {search.corrected.length > 0 && <p class="chat-find-hint">{tChat("chat.search_corrected", { words: search.corrected.join(" ") })}</p>}
      {search.widened && <p class="chat-find-hint">{tChat("chat.search_widened")}</p>}
      {sure.length > 0 && list(sure)}
      {count > 0 && meaning === "searching" && <p class="chat-find-hint is-busy">{tChat("chat.search_meaning_busy")}</p>}
      {maybe.length > 0 && <h3 class="chat-find-part">{tChat("chat.search_maybe")}</h3>}
      {maybe.length > 0 && list(maybe)}
      {count === 0 && meaning !== "searching" && <p class="chat-find-hint">{tChat("chat.search_none_hint")}</p>}
      {meaning === "offered" && <button class="chat-find-more" type="button" data-nav onClick={search.askMeaning}>{tChat("chat.search_meaning")}</button>}
      {meaning === "silent" && <p class="chat-find-hint">{tChat("chat.search_meaning_silent")}</p>}
    </div>
  );
}
