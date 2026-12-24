import { useRef } from "preact/hooks";
import { CHAT_LEVELS, type ChatLevel } from "../domain/chat-level.ts";
import { tSession } from "../i18n.ts";

const LABEL = { overview: "session.level_overview", details: "session.level_details", all: "session.level_all" } as const;
const HINT = { overview: "session.level_overview_hint", details: "session.level_details_hint", all: "session.level_all_hint" } as const;

/** Wie viel der Chat zeigt: Überblick, Details oder Alles. Pfeiltasten wechseln (WAI-ARIA Radiogruppe). */
export function ChatLevelSwitch({ level, onChange }: { level: ChatLevel; onChange: (level: ChatLevel) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (CHAT_LEVELS.indexOf(level) + step + CHAT_LEVELS.length) % CHAT_LEVELS.length;
    onChange(CHAT_LEVELS[next]!);
    group.current?.querySelectorAll<HTMLElement>("[role=radio]")[next]?.focus();
  };
  return (
    <div class="chat-level" role="radiogroup" aria-label={tSession("session.level_label")} data-testid="chat-level" ref={group} onKeyDown={move}>
      {CHAT_LEVELS.map((id) => (
        <button key={id} type="button" role="radio" aria-checked={level === id} tabIndex={level === id ? 0 : -1} title={tSession(HINT[id])} data-testid={`chat-level-${id}`} onClick={() => level !== id && onChange(id)}>
          {tSession(LABEL[id])}
        </button>
      ))}
    </div>
  );
}
