import type { SessionEvent } from "./session-event.ts";

const kindOf = (event: SessionEvent) => String((event.payload as { kind?: unknown } | null)?.kind ?? "");

/** Eine Freigabe kam dazu oder wurde entschieden. Große Rückfragen kommen ohne `kind` an, aber immer als `gate`;
 *  eine von einem Agenten beantragte Aktion meldet der Hub nur als `session.agent_request`. */
const touchesApprovals = (event: SessionEvent) => event.type === "gate" || /approval|permission|agent_request/.test(kindOf(event));

/** Die Vorgemerkten haben sich geändert; ein Stopp leert sie, ohne sie einzeln zu nennen. */
const touchesQueue = (event: SessionEvent) => /queue|^session\.stopped$/.test(kindOf(event));

function lastSeq(events: readonly SessionEvent[], touches: (event: SessionEvent) => boolean): number {
  for (let i = events.length - 1; i >= 0; i--) if (touches(events[i]!)) return events[i]!.seq;
  return 0;
}

/**
 * Woran die Ansicht merkt, dass sie Freigaben oder Vorgemerkte neu holen muss: die Nummer des jüngsten
 * Ereignisses, das sie ändert. Der Hub schreibt es erst, nachdem die Änderung gespeichert ist.
 */
export const liveRefreshOf = (events: readonly SessionEvent[]) => ({
  approvalsSeq: lastSeq(events, touchesApprovals),
  queueSeq: lastSeq(events, touchesQueue),
});
