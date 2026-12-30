import { tChat } from "../i18n.ts";
import type { EffortChoice } from "../domain/denkaufwand.ts";
import { ChatIcon } from "./ChatIcon.tsx";

const LABEL = {
  none: "chat.effort_none",
  off: "chat.effort_none",
  minimal: "chat.effort_minimal",
  low: "chat.effort_low",
  medium: "chat.effort_medium",
  high: "chat.effort_high",
  xhigh: "chat.effort_xhigh",
  max: "chat.effort_max",
} as const;
const labelOf = (level: string): string => (level in LABEL ? tChat(LABEL[level as keyof typeof LABEL]) : level);

/** Die Stufe, die gerade gilt — die gewählte oder, wenn niemand gewählt hat, die des Modells. */
function activeLevel({ current, standard }: EffortChoice): string | null {
  return current ?? standard ?? null;
}

/** Was die Auswahl zeigt: Standard des Modells voran, dann die Stufen, die das Modell annimmt. */
function EffortOptions({ choice }: { choice: EffortChoice }) {
  const { levels, standard } = choice;
  return (
    <>
      <option value="">{standard === null ? tChat("chat.effort_default") : tChat("chat.effort_default_level", { level: labelOf(standard) })}</option>
      {levels.map((level) => (
        <option key={level} value={level}>{labelOf(level)}</option>
      ))}
    </>
  );
}

const pick = (e: Event): string | null => (e.currentTarget as HTMLSelectElement).value || null;
const same = (choice: EffortChoice, onEffort: (effort: string | null) => void) => ({
  class: "chat-effort-select",
  "data-testid": "chat-effort",
  value: choice.current ?? "",
  onChange: (e: Event) => onEffort(pick(e)),
});

/** Die Denkstufe neben der Antwortlänge (ADR-0158). Kennt das Modell keine Stufen, fehlt die Auswahl ganz. */
export function ChatEffort({ choice, onEffort }: { choice: EffortChoice; onEffort(effort: string | null): void }) {
  if (choice.levels.length === 0) return null;
  return (
    <div class="chat-effort-wrap">
      <label class={`chat-effort${choice.current === null ? "" : " is-set"}`} title={tChat("chat.effort_hint")}>
        <span class="chat-effort-label">{tChat("chat.effort")}</span>
        <select {...same(choice, onEffort)}>{EffortOptions({ choice })}</select>
      </label>
    </div>
  );
}

/**
 * Dieselbe Auswahl am schmalen Bildschirm (Kai, 30.12.2026: „eine extra Zeile nimmt zu viel Platz“):
 * nur ein Icon in der Kopfzeile (ein Stern, kein Linienbild: neben ihm sitzt der Verlauf), das
 * Auswahlfeld liegt deckgleich darüber — ein Tipp öffnet die
 * Auswahlliste des Geräts — so groß und tipperfreundlich wie sonst. Der aktuelle Wert steht im
 * Namen des Feldes und in der Kurzhilfe; ist eine Stufe gesetzt, färbt sich das Icon.
 */
export function ChatEffortIcon({ choice, onEffort }: { choice: EffortChoice; onEffort(effort: string | null): void }) {
  if (choice.levels.length === 0) return null;
  const active = activeLevel(choice);
  const name = `${tChat("chat.effort")}: ${active === null ? tChat("chat.effort_default") : labelOf(active)}`;
  return (
    <label class={`chat-effort is-icon${choice.current === null ? "" : " is-set"}`} title={name}>
      <ChatIcon name="sparkle" />
      {/* Am Handy gibt es keinen Tooltip: was gewählt wurde, steht darum als Wort am Icon. Solange niemand
       * gewählt hat, ist nichts zu zeigen — die Standardstufe des Modells steht in der Auswahl. */}
      {choice.current === null ? null : <span class="chat-effort-value">{labelOf(choice.current)}</span>}
      <select {...same(choice, onEffort)} aria-label={name}>{EffortOptions({ choice })}</select>
    </label>
  );
}
