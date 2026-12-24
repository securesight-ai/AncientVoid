import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { eventDetail, isOffloaded, withBlobPayload } from "../domain/event-text.ts";
import { tSession } from "../i18n.ts";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { SessionClient } from "./ports.ts";

/** Der Abruf-Speicher gehört dem Client (je App-Instanz, nie dem Modul). */
const BLOB_CACHE = Symbol("eventBlobCache");
type WithBlobCache = { [BLOB_CACHE]?: Map<string, Promise<string>> };

/** Blob-Abruf über SessionClient.eventBlob; gleiche Refs teilen eine Anfrage. */
export function fetchEventBlob(api: Pick<SessionClient, "eventBlob">, event: NormalizedEvent): Promise<string> {
  const holder = api as WithBlobCache;
  const cache = (holder[BLOB_CACHE] ??= new Map());
  const key = `${event.sessionId}:${event.blobRef}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const request = api.eventBlob(event.sessionId, event.blobRef!).catch((error: unknown) => {
    cache.delete(key);
    throw error;
  });
  if (cache.size >= 200) cache.delete(cache.keys().next().value!);
  cache.set(key, request);
  return request;
}

export function useFullEvent(
  event: NormalizedEvent,
  api: Pick<SessionClient, "eventBlob">,
): { event: NormalizedEvent; state: "ok" | "loading" | "failed" } {
  const [loaded, setLoaded] = useState<{ ref: string | null; event: NormalizedEvent | null } | null>(null);
  const offloaded = isOffloaded(event);
  useEffect(() => {
    if (!offloaded) return;
    let alive = true;
    void fetchEventBlob(api, event).then((raw) => {
      const full = withBlobPayload(event, raw);
      if (alive) setLoaded({ ref: event.blobRef, event: isOffloaded(full) ? null : full });
    }, () => { if (alive) setLoaded({ ref: event.blobRef, event: null }); });
    return () => { alive = false; };
  }, [api, offloaded, event.blobRef, event.sessionId]);
  if (!offloaded) return { event, state: "ok" };
  if (loaded?.ref === event.blobRef) return { event: loaded.event ?? event, state: loaded.event ? "ok" : "failed" };
  return { event, state: "loading" };
}

/** Vor der Schrittzuordnung nachladen: K5-Platzhalter enthalten weder Tool-ID noch Namen. */
export function useChatEvents(events: NormalizedEvent[], api: Pick<SessionClient, "eventBlob">, withThinking = true) {
  const [loaded, setLoaded] = useState<Map<string, NormalizedEvent | null>>(new Map());
  const keyOf = (e: NormalizedEvent) => `${e.sessionId}:${e.seq}:${e.blobRef}`;
  const needed = events.filter((e) => isOffloaded(e) && (e.type === "tool_use" || e.type === "tool_result" || (withThinking && e.type === "thinking")));
  useEffect(() => {
    let alive = true;
    const batch = needed.filter((e) => !loaded.has(keyOf(e))).slice(0, 4);
    if (batch.length === 0) return;
    void Promise.all(batch.map(async (event) => {
      try {
        const full = withBlobPayload(event, await fetchEventBlob(api, event));
        return [keyOf(event), isOffloaded(full) ? null : full] as const;
      } catch {
        return [keyOf(event), null] as const;
      }
    })).then((results) => {
      if (alive) setLoaded((prev) => {
        const next = new Map(prev);
        const kept = new Set(needed.map(keyOf));
        for (const key of next.keys()) if (!kept.has(key)) next.delete(key);
        for (const [key, value] of results) next.set(key, value);
        return next;
      });
    });
    return () => { alive = false; };
  }, [events, api, loaded, withThinking]);
  return {
    events: useMemo(() => events.map((e) => loaded.get(keyOf(e)) ?? e), [events, loaded]),
    failed: needed.some((e) => loaded.get(keyOf(e)) === null),
    retry: () => setLoaded((prev) => new Map([...prev].filter(([, value]) => value !== null))),
  };
}

/**
 * Der volle Inhalt eines ausgelagerten Ereignisses: `null`, solange nichts geladen ist (die Zeile zeigt die
 * Kurzfassung). Ein Fehlschlag steht als Text da; beim Unmount oder Wechsel des Ereignisses wird die Antwort verworfen.
 */
export function useEventBlobText(event: NormalizedEvent, api: Pick<SessionClient, "eventBlob">): string | null {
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
  return blob;
}
