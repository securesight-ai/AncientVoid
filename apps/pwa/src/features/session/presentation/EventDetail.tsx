import { useSessionApi } from "../application/use-session-api.ts";
import { useEventBlobText } from "../application/event-blobs.ts";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { eventDetail } from "../domain/event-text.ts";

export function EventDetail({ event }: { event: NormalizedEvent }) {
  const blob = useEventBlobText(event, useSessionApi());
  return <pre class="event-detail">{blob ?? eventDetail(event)}</pre>;
}
