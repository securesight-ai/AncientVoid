import { START_SUGGESTION_KEYS } from "../domain/start.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon, type ChatIconName } from "./ChatIcon.tsx";

/** The three fixed suggestions, each with one line icon. */
const SUGGESTION_ICONS: Record<(typeof START_SUGGESTION_KEYS)[number], ChatIconName> = {
  "chat.suggest_plan": "sliders",
  "chat.suggest_summarize": "summarize",
  "chat.suggest_explain": "sparkle",
};

/**
 * The empty start: brand orb, kicker, headline with one gradient word, three suggestions.
 * The copy comes unchanged from the catalogue; only the last word gets its own span.
 */
export function ChatEmpty({ onPick }: { onPick(prompt: string): void }) {
  const headline = tChat("chat.headline");
  const cut = headline.lastIndexOf(" ");
  const lead = cut > 0 ? headline.slice(0, cut + 1) : "";
  const last = cut > 0 ? headline.slice(cut + 1) : headline;
  return (
    <div class="chat-empty">
      <div class="chat-hero" aria-hidden="true">
        <span class="chat-orb">
          <span class="chat-bubble-mark">
            <span class="chat-bubble-dots">
              <span class="chat-bubble-dot" />
              <span class="chat-bubble-dot" />
              <span class="chat-bubble-dot" />
            </span>
          </span>
        </span>
      </div>
      <div class="chat-kicker">
        <span class="chat-kicker-dot" aria-hidden="true" />
        {tChat("chat.brand")} · {tChat("chat.brand_note")}
      </div>
      <h1 class="chat-headline">
        {lead}
        <span class="chat-accent-word">{last}</span>
      </h1>
      <p class="chat-subline">{tChat("chat.subline")}</p>
      <div class="chat-suggestions">
        {START_SUGGESTION_KEYS.map((key) => (
          <button class="chat-suggestion" type="button" onClick={() => onPick(tChat(key))}>
            <span class="chat-suggestion-icon" aria-hidden="true">
              <ChatIcon name={SUGGESTION_ICONS[key]} />
            </span>
            <span>{tChat(key)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
