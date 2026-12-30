import type { RefObject } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ChatConversationState } from "../application/conversation.ts";
import type { ChatFrame } from "../application/frame.ts";
import { useChatJump } from "../application/use-chat-jump.ts";
import { useChatSearch } from "../application/use-chat-search.ts";
import { entryAt } from "../domain/spot.ts";
import type { ChatSearchTarget } from "./ChatSearch.tsx";
import { forgetSpot, revealSpot } from "./reveal.ts";

/** Ab hier steht die Verlaufsleiste neben dem Gespräch; darunter verdeckt sie es. */
const railBeside = (): boolean => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches;

/**
 * Die Verlaufsleiste samt Suche und Sprung zur gefundenen Nachricht (ADR-0191). Die Leiste ist auf dem Desktop anfangs offen,
 * auf dem Handy zu. Dort geht sie auch zu, sobald ein Gespräch gewählt ist; die Treffer bleiben für das nächste Öffnen stehen.
 */
export function useChatFinder(ports: ChatFrame, state: ChatConversationState, at: { sessionId: string | null; seq: number | null }, scroller: RefObject<HTMLDivElement | null>) {
  const [railOpen, setRailOpen] = useState(railBeside);
  const search = useChatSearch(ports.search, state.profile?.enabled === true ? state.profile.project : null);
  const { spot, aim } = useChatJump(ports.conversation, at.sessionId, at.seq);
  useEffect(() => {
    const entry = spot && entryAt(state.entries, spot.seq);
    const el = entry && scroller.current?.querySelector(`[data-seq="${entry.seq}"]`);
    if (scroller.current && el) revealSpot(scroller.current, el, spot.words);
  }, [spot]);
  useEffect(() => {
    if (search.text === "") forgetSpot();
  }, [search.text]);

  const openChat = (sessionId: string, seq?: number): void => {
    if (!railBeside()) setRailOpen(false);
    ports.showSession(sessionId, seq);
  };
  const openHit = (hit: ChatSearchTarget): void => {
    aim(hit);
    openChat(hit.sessionId, hit.seq ?? undefined);
  };
  return { railOpen, setRailOpen, search, openChat, openHit };
}
