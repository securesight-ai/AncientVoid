import { useEffect, useState } from "preact/hooks";
import { reviewOfferLanguage, splitFollowUpLine } from "@ancientvoid/contracts";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { visibleEventText } from "../domain/event-text.ts";
import { Chip } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";

/** ADR-0194: die Folgefragen der letzten Antwort — wie im Chat, hier über dem Eingabefeld der Profi-Ansicht. */
export function lastAssistantFollowUps(events: readonly NormalizedEvent[]): string[] {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.type === "user") return [];
    if (event.type === "assistant") return splitFollowUpLine(visibleEventText(event)).suggestions;
  }
  return [];
}

/** Restzeit als m:ss; tickt jede Sekunde, solange die Frist läuft. */
function useLeft(dueAt: string | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!dueAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [dueAt]);
  if (!dueAt) return null;
  const s = Math.max(0, Math.ceil((Date.parse(dueAt) - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Ein Tipp schickt den Vorschlag als ganz normale Nachricht. Nur am Review-Angebot läuft der Countdown des Hubs: Den Text,
 * der nach Ablauf hinausgeht, legt der Hub fest, nicht die Antwort (PRD §8.5).
 */
export function FollowUpChips({ suggestions, reviewDue, disabled, onPick }: { suggestions: readonly string[]; reviewDue: string | null; disabled: boolean; onPick: (text: string) => void }) {
  const left = useLeft(reviewDue);
  return (
    <div class="quick-confirm follow-up-chips" role="group" aria-label={tSession("session.follow_ups")} data-testid="follow-up-chips">
      {suggestions.map((text) => {
        const timed = left !== null && reviewOfferLanguage(text) !== null;
        return (
          <Chip key={text} disabled={disabled} onClick={() => onPick(text)} {...(timed ? { title: tSession("session.review_timer_hint") } : {})}>
            {text}
            {timed && <span class="dim" data-testid="review-countdown"> · {tSession("session.review_timer_left", { time: left })}</span>}
          </Chip>
        );
      })}
    </div>
  );
}
