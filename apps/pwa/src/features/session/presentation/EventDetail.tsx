import { useEffect, useState } from "preact/hooks";
import { useSessionApi } from "../application/use-session-api.ts";
import { fetchEventBlob } from "../application/event-blobs.ts";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { isOffloaded, withBlobPayload } from "../domain/event-text.ts";
import { tSession } from "../i18n.ts";

export function eventDetail(event: NormalizedEvent): string {
  const payload = event.payload;
  for (const key of ["text", "output", "error"] as const) {
    const value = payload[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return event.summary;
  }
}

export function EventDetail({ event }: { event: NormalizedEvent }) {
  const api = useSessionApi();
  const [blob, setBlob] = useState<string | null>(null);
  useEffect(() => {
    if (!event.blobRef) return;
    let alive = true;
    fetchEventBlob(api, event)
      .then((text) => {
        if (alive) setBlob(isOffloaded(event) ? eventDetail(withBlobPayload(event, text)) : text);
      })
      .catch(() => {
        if (alive) setBlob(tSession("session.details_load_failed"));
      });
    return () => {
      alive = false;
    };
  }, [api, event.blobRef, event.sessionId]);
  return <pre class="event-detail">{blob ?? eventDetail(event)}</pre>;
}
