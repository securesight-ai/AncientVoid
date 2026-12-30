import { useEffect, useState } from "preact/hooks";
import { reviewOfferLanguage } from "@ancientvoid/contracts";
import { tChat } from "../i18n.ts";

/**
 * Die Weiterfragen unter der letzten Antwort: was das Modell selbst vorgeschlagen hat, sonst was die Zusatzanfrage des Hubs
 * geholt hat (Plan Schritt 9). Gibt es beides nicht, steht hier nichts — feste Ersatztexte wie „Erklär es genauer“ passten
 * zufällig oder gar nicht (ADR-0179, Nachtrag).
 */
export interface ChatFollowUpsProps {
  vorschlaege: readonly string[];
  /** Weiterfragen aus der Zusatzanfrage — nur gefüllt, wenn die Antwort selbst keine nennt. */
  zusatz: readonly string[];
  /** ADR-0194: Frist des Review-Timers; nur der Knopf des Review-Angebots zeigt sie. */
  reviewDue?: string | null;
  onFollowUp(prompt: string): void;
}

/** Restzeit als m:ss; tickt jede Sekunde, solange die Frist läuft (Kopie aus session/FollowUpChips, R5). */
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

export function ChatFollowUps({ vorschlaege, zusatz, reviewDue, onFollowUp }: ChatFollowUpsProps) {
  const left = useLeft(reviewDue ?? null);
  const fragen = vorschlaege.length > 0 ? vorschlaege : zusatz;
  if (fragen.length === 0) return null;
  return (
    <div class="chat-followups" role="group" aria-label={tChat("chat.followups_label")}>
      <span class="chat-followups-label">{tChat("chat.followups_label")}</span>
      {fragen.map((frage) => {
        const timed = left !== null && reviewOfferLanguage(frage) !== null;
        return (
          <button class="chat-followup" type="button" onClick={() => onFollowUp(frage)} key={frage} {...(timed ? { title: tChat("chat.review_timer_hint") } : {})}>
            <span class="chat-followup-text">{frage}</span>
            {timed && <span class="chat-followup-timer" data-testid="review-countdown">{tChat("chat.review_timer_left", { time: left })}</span>}
            <span class="chat-followup-pfeil" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
