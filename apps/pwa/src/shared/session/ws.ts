import type { EmittedStreamFrame, SessionTailTicket } from "@ancientvoid/contracts";
import { defaultLogger } from "../logging/index.ts";
import { newEvents, resyncDelayMs, shouldResync } from "./ws-protocol.ts";

const log = defaultLogger.child({ scope: "tail" });

/**
 * WS delta-protocol client (counterpart of apps/hub/src/ws.ts).
 * Tracks seq per session, detects gaps, resyncs from the store.
 * Reconnects with exponential backoff; reports connection state.
 */
export interface NormalizedEvent {
  seq: number;
  ts: string;
  sessionId: string;
  type: string;
  summary: string;
  payload: Record<string, unknown>;
  blobRef: string | null;
  /** BUG-0471: nur an einer gefügten Nachricht (`assistantMessages`) — `seq` ihres letzten Abschnitts. */
  endSeq?: number;
  tokensEst?: number;
  /** ADR-0004: Kontingent-Schnappschuss des Providers — Fenster mit
   * utilization/resetsAt, Grundlage der Limit-Wiederaufnahme (ADR-0076
   * Nachtrag). */
  usageQuota?: { windows: { id: string; utilization: number; resetsAt: string }[] };
}

export interface TailConnection {
  close(): void;
}

/** Lebenszeichen einer stillen Leitung: nach Standby oder Netzwechsel meldet der Browser einen toten
 * Socket minutenlang nicht. Ohne Nachricht binnen der Frist gilt er als tot. */
const HEARTBEAT_MS = 25_000;
const PONG_DEADLINE_MS = 8000;
/** So lange darf der Aufbau eines Sockets dauern. */
const OPEN_DEADLINE_MS = 10_000;

const tails = new Set<() => void>();

/** Der Hub ist (wieder) da: Leitungen in der Wartezeit verbinden sofort, offene beweisen, dass sie leben. */
export function wakeTails(): void {
  for (const wake of [...tails]) wake();
}

const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/** ADR-0083: transiente Live-Frames — kein Ereignis, nicht persistiert, kein seq des
 * Event-Protokolls. Eine Lücke ist hier ausdrücklich kein Resync-Anlass: der dauerhafte
 * Block holt alles ein. */
/** ADR-0083: dieselbe Rahmenform, die Hub und Adapter verwenden (`contracts`) — eine
 * Definition für Leitung und Anzeige, damit ein Feld nie nur auf einer Seite existiert. */
type StreamFrameView = EmittedStreamFrame;

export interface TailOptions {
  url: string;
  token: string;
  sessionId: string;
  /** EPIC-P6: set for a session on another host of the fleet. */
  hostId?: string | null;
  onEvents: (events: NormalizedEvent[]) => void;
  /** BUG-0404: eine Lücke, die kein resync mehr schließt, wird vor der Annahme genau einmal
   *  gemeldet (`from` = erste fehlende seq, `to` = erste seq danach) — nie stillschweigend. */
  onGap?: (gap: { from: number; to: number }) => void;
  /** ADR-0083: echtes Streaming — Teiltexte, bevor der Block eintrifft. */
  onFrames?: (frames: StreamFrameView[]) => void;
  onState: (state: "connecting" | "live" | "reconnecting" | "closed") => void;
}

export function connectTail(opts: TailOptions): TailConnection {
  let lastSeq = 0;
  let closedByUser = false;
  let socket: WebSocket | null = null;
  let backoffMs = 500;
  let resyncedFrom = -1;
  let resyncAttempts = 0;
  let resyncTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let ticketRequest: AbortController | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const wsBase = opts.url.replace(/^http/, "ws");
  const scope = opts.hostId ? `/api/hosts/${encodeURIComponent(opts.hostId)}` : "/api";
  const path = `${scope}/events/${encodeURIComponent(opts.sessionId)}/tail`;

  const reconnect = () => {
    if (closedByUser) return;
    opts.onState("reconnecting");
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined;
      void open();
    }, backoffMs);
    backoffMs = Math.min(backoffMs * 2, 10_000);
  };

  /** Socket abräumen, ohne auf `onclose` zu warten — auf toter Leitung kommt das erst nach Minuten. */
  const discard = () => {
    clearInterval(heartbeat);
    clearTimeout(deadline);
    deadline = undefined;
    if (resyncTimer) clearTimeout(resyncTimer);
    resyncTimer = null;
    const old = socket;
    socket = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = null;
    old.close();
  };
  const expectAnswer = (ms: number) => {
    deadline ??= setTimeout(() => {
      discard();
      reconnect();
    }, ms);
  };
  const ping = () => {
    if (socket?.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "ping" }));
    expectAnswer(PONG_DEADLINE_MS);
  };
  const wake = () => {
    if (closedByUser || isHidden()) return;
    backoffMs = 500;
    if (reconnectTimer !== undefined) {
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      void open();
    } else ping();
  };
  const onVisibility = () => {
    // Eine Frist, die im Schlaf ablief, wäre kein Beleg: verdeckt wird nicht gewartet.
    if (isHidden()) {
      if (socket?.readyState === WebSocket.OPEN) {
        clearTimeout(deadline);
        deadline = undefined;
      }
    } else wake();
  };

  const open = async () => {
    if (closedByUser) return;
    const request = new AbortController();
    ticketRequest = request;
    const timeout = setTimeout(() => request.abort(), 10_000);
    try {
      const response = await fetch(`${opts.url}${path}-ticket`, {
        method: "POST",
        headers: { authorization: `Bearer ${opts.token}` },
        signal: request.signal,
      });
      if (closedByUser) return;
      if ([401, 403, 404].includes(response.status)) {
        opts.onState("closed");
        return;
      }
      if (!response.ok) {
        reconnect();
        return;
      }
      const { ticket } = (await response.json()) as SessionTailTicket;
      if (closedByUser) return;
      if (typeof ticket !== "string" || !ticket) throw new Error("missing tail ticket");
      socket = new WebSocket(`${wsBase}${path}?ticket=${encodeURIComponent(ticket)}`);
      expectAnswer(OPEN_DEADLINE_MS);
      heartbeat = setInterval(() => {
        if (!isHidden()) ping();
      }, HEARTBEAT_MS);
    } catch {
      reconnect();
      return;
    } finally {
      clearTimeout(timeout);
      ticketRequest = undefined;
    }

    socket.onopen = () => {
      socket?.send(JSON.stringify({ type: "hello", lastSeq }));
    };

    socket.onmessage = (msg) => {
      if (closedByUser) return;
      clearTimeout(deadline);
      deadline = undefined;
      try {
        const data = JSON.parse(String(msg.data)) as
          | { type: "events"; events: NormalizedEvent[]; highWater: number; dropped: boolean; baseline?: boolean }
          | { type: "welcome"; lastSeq: number }
          | { type: "error"; message: string }
          | { type: "pong" }
          | { type: "stream"; sessionId: string; frames: StreamFrameView[] };
        if (data.type === "events" || data.type === "welcome") backoffMs = 500;
        if (data.type === "events") {
          // BUG-0026: an opening view starts at the newest history page.
          if (data.baseline && lastSeq === 0 && data.events[0]) lastSeq = data.events[0].seq - 1;
          const incoming = newEvents(lastSeq, data.events);
          const first = incoming[0];
          if (resyncedFrom !== lastSeq) {
            resyncedFrom = lastSeq;
            resyncAttempts = 0;
          }
          if (shouldResync(lastSeq, first?.seq, data.dropped, resyncAttempts)) {
            // Gap or dropped batch — resync from last known seq, with backoff and a bounded number of tries.
            if (!resyncTimer) {
              const since = lastSeq;
              resyncTimer = setTimeout(() => {
                resyncTimer = null;
                if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "resync", since }));
              }, resyncDelayMs(resyncAttempts));
              resyncAttempts++;
            }
            return;
          }
          if (incoming.length > 0) {
            if (first && first.seq > lastSeq + 1) opts.onGap?.({ from: lastSeq + 1, to: first.seq });
            lastSeq = incoming[incoming.length - 1]!.seq;
            resyncedFrom = -1;
            resyncAttempts = 0;
            opts.onState("live");
            opts.onEvents(incoming);
          }
        } else if (data.type === "welcome") {
          opts.onState("live");
        } else if (data.type === "stream") {
          opts.onFrames?.(data.frames);
        } else if (data.type === "error") {
          log.warn("server", { message: data.message });
        }
      } catch {
        // ignore malformed frame
      }
    };

    socket.onclose = () => {
      discard();
      reconnect();
    };
  };

  opts.onState("connecting");
  void open();
  tails.add(wake);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  if (typeof window !== "undefined") window.addEventListener("online", wake);

  return {
    close() {
      closedByUser = true;
      tails.delete(wake);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      if (typeof window !== "undefined") window.removeEventListener("online", wake);
      ticketRequest?.abort();
      clearTimeout(reconnectTimer);
      discard();
    },
  };
}
