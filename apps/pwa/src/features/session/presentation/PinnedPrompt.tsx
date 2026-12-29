import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { useSessionApi } from "../application/use-session-api.ts";
import { visibleEventText } from "../domain/event-text.ts";
import { useFullEvent } from "../application/event-blobs.ts";
import { usePromptInView } from "../application/use-prompt-in-view.ts";
import { tSession } from "../i18n.ts";

/** Der letzte Auftrag als schmaler Streifen über dem Gespräch, aber nur, wenn er dort gerade nicht zu sehen ist. */
export function PinnedPrompt({ event, onJump, tail }: { event: NormalizedEvent; onJump: () => void; tail: { current: HTMLElement | null } }) {
  const inView = usePromptInView(tail, event.seq);
  const { event: full } = useFullEvent(event, useSessionApi());
  const text = visibleEventText(full);
  if (inView) return null;
  return <button type="button" class="pinned-prompt" aria-label={tSession("session.last_order", { "text": text })} title={text} onClick={onJump}>
    <span class="pinned-prompt-label">{tSession("session.last_prompt")}</span>
    <span class="pinned-prompt-text">{text}</span>
    <span aria-hidden="true">↑</span>
  </button>;
}
