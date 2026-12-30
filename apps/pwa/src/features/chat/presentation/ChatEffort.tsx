import { tChat } from "../i18n.ts";
import type { EffortChoice } from "../domain/denkaufwand.ts";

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

/** Die Denkstufe neben der Antwortlänge (ADR-0158). Kennt das Modell keine Stufen, fehlt die Auswahl ganz. */
export function ChatEffort({ choice, onEffort }: { choice: EffortChoice; onEffort(effort: string | null): void }) {
  const { levels, current, standard } = choice;
  if (levels.length === 0) return null;
  return (
    <div class="chat-effort-wrap">
      <label class={`chat-effort${current === null ? "" : " is-set"}`} title={tChat("chat.effort_hint")}>
        <span class="chat-effort-label">{tChat("chat.effort")}</span>
        <select class="chat-effort-select" data-testid="chat-effort" value={current ?? ""} onChange={(e) => onEffort((e.currentTarget as HTMLSelectElement).value || null)}>
          <option value="">{standard === null ? tChat("chat.effort_default") : tChat("chat.effort_default_level", { level: labelOf(standard) })}</option>
          {levels.map((level) => (
            <option key={level} value={level}>{labelOf(level)}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
