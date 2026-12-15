import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { useSessionApi } from "../application/use-session-api.ts";
import { visibleEventText } from "../domain/event-text.ts";
import { useFullEvent } from "../application/event-blobs.ts";
import { tSession } from "../i18n.ts";

export function PinnedPrompt({ event, onJump }: { event: NormalizedEvent; onJump: () => void }) {
  const { event: full } = useFullEvent(event, useSessionApi());
  const text = visibleEventText(full);
  return <button type="button" class="pinned-prompt" aria-label={tSession("session.last_order", { "text": text })} title={text} onClick={onJump}>
    <span class="pinned-prompt-label">{tSession("session.last_prompt")}</span>
    <span class="pinned-prompt-text">{text}</span>
    <span aria-hidden="true">↑</span>
  </button>;
}
