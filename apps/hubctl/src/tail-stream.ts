/**
 * `hubctl sessions tail`: der Ereignis-Strom einer Session über den WebSocket des
 * Hubs, mit Wiederverbindung und Backoff — ein laufender Tail überlebt einen
 * Hub-Neustart. Aus cli.ts herausgelöst: der Strom ist eine eigene Mechanik,
 * und die Unterbefehle in cli.ts brauchen den Platz.
 */
import type { NormalizedEvent, SessionTailTicket, WsServerMessage } from "@ancientvoid/contracts";
import { BASE, api } from "./api.ts";

/** Exported for unit testing — building this by hand (vs. the URL API) is
 * exactly how BUG-0005 (ws:://host, an invalid URL) slipped in unnoticed. */
export function buildWsUrl(base: string, ticket: string, sessionId: string): string {
  return `${base.replace(/^http/, "ws")}/api/events/${encodeURIComponent(sessionId)}/tail?ticket=${encodeURIComponent(ticket)}`;
}

/** Eine 4xx-Antwort des Hubs ist endgültig; alles andere ist ein neuer Versuch wert. */
function isClientError(err: unknown): boolean {
  const status = err instanceof Error ? err.cause : undefined;
  return typeof status === "number" && status >= 400 && status < 500;
}

export async function* followWs(sessionId: string): AsyncGenerator<NormalizedEvent> {
  let lastSeq = 0;
  let delayMs = 500;
  let connected = false;
  const backoff = async (): Promise<void> => {
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(delayMs * 2, 10_000);
  };
  for (;;) {
    let ticket: string;
    try {
      ({ ticket } = await api<SessionTailTicket>(`/api/events/${encodeURIComponent(sessionId)}/tail-ticket`, {
        method: "POST", signal: AbortSignal.timeout(10_000),
      }));
    } catch (err) {
      // A running tail outlives a hub restart; a rejection (4xx) is final.
      if (!connected || isClientError(err)) throw err;
      await backoff();
      continue;
    }
    const socket = new WebSocket(buildWsUrl(BASE, ticket, sessionId));
    const queue: NormalizedEvent[] = [];
    let wake: (() => void) | undefined;
    let closed: CloseEvent | undefined;
    let serverError: string | undefined;
    socket.onopen = () => socket.send(JSON.stringify({ type: "hello", lastSeq }));
    socket.onmessage = (msg: MessageEvent) => {
      try {
        const data = JSON.parse(String(msg.data)) as WsServerMessage;
        if (data.type === "events" || data.type === "welcome") {
          connected = true;
          delayMs = 500;
        }
        if (data.type === "events") queue.push(...data.events);
        if (data.type === "error") serverError = data.message;
      } catch {
        serverError = "Invalid session tail frame";
      }
      wake?.();
    };
    socket.onclose = (event) => {
      closed = event;
      wake?.();
    };

    try {
      while (!closed || queue.length > 0) {
        if (serverError) throw new Error(serverError);
        if (queue.length === 0) await new Promise<void>((resolve) => { wake = resolve; });
        for (const event of queue.splice(0)) {
          if (event.seq <= lastSeq) continue;
          lastSeq = event.seq;
          yield event;
        }
      }
      if (serverError) throw new Error(serverError);
      if (closed.code === 1000) return;
      if (closed.code !== 1006 && closed.code !== 1011 && closed.code !== 1012 && closed.code !== 1013) {
        throw new Error(`Session tail closed (${closed.code}): ${closed.reason}`);
      }
    } finally {
      socket.close();
    }
    await backoff();
  }
}
