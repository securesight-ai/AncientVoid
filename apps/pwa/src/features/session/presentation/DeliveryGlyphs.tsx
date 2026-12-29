import { tSession } from "../i18n.ts";

/** Zeichen der Zustellwahl und des Sendeknopfs (ADR-0085, Nachtrag 18.11.): Linien statt Emoji, auf jedem Gerät gleich. */
const PATHS = {
  warten: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 7.800V12l2.900 1.800",
  lenken: "M13 3.500 6 13.300h4.800L10 20.500l7.200-10H12.400z",
  senden: "M12 18.500v-13M6.300 11.200 12 5.500l5.700 5.700",
} as const;

export function DeliveryGlyph({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg class="composer-glyph" data-glyph={name} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/**
 * Wann die Nachricht ankommt: am Zugende oder sofort in den laufenden Zug. Ein Schalter mit zwei Plätzen; der gewählte trägt
 * sein Wort, der andere bleibt als Zeichen sichtbar, damit klar ist, dass es ihn gibt.
 */
export function DeliverySwitch({ now, onToggle }: { now: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={now}
      class="delivery-choice"
      data-testid="delivery-toggle"
      data-now={now}
      aria-label={now ? tSession("session.delivery_steer_now") : tSession("session.delivery_wait")}
      title={now ? tSession("session.steer_now_hint") : tSession("session.wait_hint")}
      onClick={onToggle}
    >
      <span class={now ? "" : "is-on"}><DeliveryGlyph name="warten" />{!now && <b>{tSession("session.at_turn_end")}</b>}</span>
      <span class={now ? "is-on" : ""}><DeliveryGlyph name="lenken" />{now && <b>{tSession("session.steer_word")}</b>}</span>
    </button>
  );
}
