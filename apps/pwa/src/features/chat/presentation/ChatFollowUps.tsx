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
  onFollowUp(prompt: string): void;
}

export function ChatFollowUps(props: ChatFollowUpsProps) {
  const { vorschlaege, zusatz, feste, onFollowUp } = props;
  if (vorschlaege.length === 0 && zusatz.length === 0 && feste.length === 0) return null;
  const knopf = (text: string, schluessel: string) => (
    <button class="chat-followup" type="button" onClick={() => onFollowUp(text)} key={schluessel}>
      <span class="chat-followup-text">{text}</span>
      <span class="chat-followup-pfeil" aria-hidden="true" />
    </button>
  );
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
