import type { ChatPlaceView } from "../application/use-chat-place.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";

const PROBLEM_TEXT = {
  denied: "chat.place_denied",
  unavailable: "chat.place_unavailable",
  timeout: "chat.place_timeout",
  insecure: "chat.place_insecure",
} as const;

/** Über 1 km ist nur noch die Gegend bekannt; dann sind Meter Scheingenauigkeit. */
function accuracyText(meters: number): string {
  if (meters < 1000) return tChat("chat.place_on_m", { n: Math.max(5, Math.round(meters / 5) * 5) });
  return tChat("chat.place_on_km", { n: Math.round(meters / 1000) });
}

/** Die Stecknadel in der Ecke der Eingabe (ADR-0193). */
export function ChatPlacePin({ place }: { place: ChatPlaceView }) {
  const on = place.phase === "on" || place.phase === "locating";
  const label = tChat(on ? "chat.place_off" : "chat.place_share");
  return (
    <button class={`chat-pin is-${place.phase}`} type="button" aria-label={label} title={label} aria-pressed={on} onClick={place.toggle}>
      <ChatIcon name="pin" />
    </button>
  );
}

/** Die Zeile über der Eingabe: Angebot mit Erklärung, was gerade geteilt wird, oder was im Weg steht. */
export function ChatPlaceLine({ place }: { place: ChatPlaceView }) {
  if (place.phase === "explain" || place.offered) {
    return (
      <div class="chat-place is-offer" role="group" aria-label={tChat("chat.place_share")}>
        <p class="chat-place-text"><strong>{tChat(place.offered ? "chat.place_offer" : "chat.place_share")}</strong> {tChat("chat.place_where")}</p>
        <span class="chat-place-actions">
          <button class="chat-place-yes" type="button" onClick={place.accept}>{tChat("chat.place_yes")}</button>
          <button class="chat-place-no" type="button" onClick={place.dismiss}>{tChat("chat.place_no")}</button>
        </span>
      </div>
    );
  }
  if (place.phase === "off") return null;
  return (
    <div class={`chat-place is-${place.phase}`} role="status">
      <ChatIcon name="pin" />
      <p class="chat-place-text">
        {place.phase === "problem" ? tChat(PROBLEM_TEXT[place.problem ?? "unavailable"]) : place.phase === "locating" || place.accuracyM === null ? tChat("chat.place_locating") : accuracyText(place.accuracyM)}
      </p>
      <button class="chat-place-close" type="button" aria-label={tChat("chat.place_off")} title={tChat("chat.place_off")} onClick={place.dismiss}><ChatIcon name="close" /></button>
      {place.phase === "problem" && place.problem !== "insecure" && (
        <span class="chat-place-actions"><button class="chat-place-no" type="button" onClick={place.toggle}>{tChat("chat.place_retry")}</button></span>
      )}
    </div>
  );
}
