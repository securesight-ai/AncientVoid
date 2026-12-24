import type { SessionEvent } from "../domain/session-event.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import { chatItemsOf, type ChatLevel } from "../domain/chat-level.ts";
import type { OwnTurnChoice } from "../domain/turns.ts";
import { BACKGROUND_ROWS } from "./tail-constants.ts";

export function chatItemsForTab(
  tab: SessionTab,
  events: readonly SessionEvent[],
  live: boolean,
  backgroundTile: boolean,
  promptSeq: number | undefined,
  /** EPIC-P117: die Einmalwahl dieses Geräts, deren Echo noch aussteht. */
  ownTurnChoice: OwnTurnChoice | null,
  level: ChatLevel,
) {
  if (tab !== "chat") return [];
  const all = chatItemsOf(events, live, level, ownTurnChoice);
  if (!backgroundTile || all.length <= BACKGROUND_ROWS) return all;
  const recent = all.slice(-BACKGROUND_ROWS);
  const prompt = all.find(
    (item) => item.kind === "event" && item.event.seq === promptSeq,
  );
  return prompt && !recent.includes(prompt)
    ? [prompt, ...recent.slice(1)]
    : recent;
}
