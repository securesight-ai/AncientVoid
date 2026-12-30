import { useEffect, useState } from "preact/hooks";
import { reviewOfferLanguage } from "@ancientvoid/contracts";
import { tChat, tChatDynamic } from "../i18n.ts";
import type { ChatFollowUpId } from "../domain/followups.ts";

/**
 * Die Knöpfe unter einer Antwort. Drei Herkünfte, klare Rangfolge: was das Modell selbst vorgeschlagen
 * hat, passt zum Gesagten; was die Zusatzanfrage des Hubs geholt hat (Plan Schritt 9), füllt die Lücke,
 * wenn das Modell nichts gesetzt hat; die festen Knöpfe sind der Ausweich für beides nicht.
 */
export interface ChatFollowUpsProps {
  vorschlaege: readonly string[];
  /** Weiterfragen aus der Zusatzanfrage — nur gefüllt, wenn die Antwort selbst keine nennt. */
  zusatz: readonly string[];
  feste: readonly ChatFollowUpId[];
  /** ADR-0193: Frist des Review-Timers; nur der Knopf des Review-Angebots zeigt sie. */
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

export function ChatFollowUps(props: ChatFollowUpsProps) {
  const { vorschlaege, zusatz, feste, onFollowUp } = props;
  const left = useLeft(props.reviewDue ?? null);
  if (vorschlaege.length === 0 && zusatz.length === 0 && feste.length === 0) return null;
  const knopf = (text: string, schluessel: string) => {
    const timed = left !== null && reviewOfferLanguage(text) !== null;
    return (
    <button class="chat-followup" type="button" onClick={() => onFollowUp(text)} key={schluessel} {...(timed ? { title: tChat("chat.review_timer_hint") } : {})}>
      <span class="chat-followup-text">{text}</span>
      {timed && <span class="chat-followup-timer" data-testid="review-countdown">{tChat("chat.review_timer_left", { time: left })}</span>}
      <span class="chat-followup-pfeil" aria-hidden="true" />
    </button>
    );
  };
  return (
    <div class="chat-followups" role="group" aria-label={tChat("chat.followups_label")}>
      <span class="chat-followups-label">{tChat("chat.followups_label")}</span>
      <span class="chat-followups-zeile">
        {vorschlaege.map((vorschlag) => knopf(vorschlag, vorschlag))}
        {vorschlaege.length > 0 ? zusatz.map((frage) => knopf(frage, frage)) : null}
        {vorschlaege.length === 0 && zusatz.length === 0 ? feste.map((id) => knopf(tChatDynamic(`chat.fu_${id}`), id)) : null}
      </span>
    </div>
  );
}
