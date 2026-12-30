/**
 * EPIC-P112 T112.144: WS-Handshake und Rahmen zur PWA — Tickets, Frames, Backpressure.
 * Das Diktat selbst (Grenzen, Timer, Ereignisse) ist eine Sitzung in application.
 */
import {
  STT_STREAM_MAX_BUFFERED_BYTES,
  STT_STREAM_MAX_EVENT_BYTES,
  STT_STREAM_MAX_PENDING_TICKETS,
  STT_STREAM_TICKET_TTL_MS,
  type SttStreamEvent,
  type SttStreamTicket,
} from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import WebSocket, { type RawData } from "ws";
import type { SttStreamCommand, SttStreamSessions } from "../application/stt-stream.ts";
import { spokenLanguage } from "../domain/stt.ts";
import { extractToken } from "../../../shared/session/auth.ts";
import { StreamTickets } from "../../../shared/session/stream-tickets.ts";

function sttPreviewEvent(socket: WebSocket, event: SttStreamEvent): void {
  const payload = JSON.stringify(event);
  if (socket.readyState === WebSocket.OPEN && Buffer.byteLength(payload) <= STT_STREAM_MAX_EVENT_BYTES && socket.bufferedAmount <= STT_STREAM_MAX_BUFFERED_BYTES) {
    socket.send(payload);
  } else if (socket.readyState === WebSocket.OPEN) {
    socket.close(1013, "STT stream backpressure");
  }
}

function parseRaw(raw: RawData): string {
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

function audioCommand(raw: RawData): SttStreamCommand {
  return { type: "audio", chunk: Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer) };
}

function textCommand(raw: RawData): SttStreamCommand {
  let message: { type?: unknown } | null;
  try {
    message = JSON.parse(parseRaw(raw)) as typeof message;
  } catch {
    return { type: "invalid" };
  }
  // BUG-0439: `JSON.parse("null")` wirft nicht; der Zugriff darunter tat es — als unbehandelte
  // Ausnahme im Listener, was den Hub-Prozess beendete. Ein Rahmen ist immer ein Objekt.
  if (message === null) return { type: "invalid" };
  if (message.type === "finish") return { type: "finish" };
  if (message.type === "cancel") return { type: "cancel" };
  return { type: "unknown" };
}

/** `sessionsFor` fragt bei jedem Diktat neu: Die eigene Erkennung kommt und geht im laufenden Betrieb. */
export function registerSttStreamRoutes(app: FastifyInstance, sessionsFor: (language?: "de" | "en") => SttStreamSessions | undefined): void {
  const tickets = new StreamTickets<{ language: "de" | "en" | undefined }>(STT_STREAM_TICKET_TTL_MS, STT_STREAM_MAX_PENDING_TICKETS);

  app.addHook("preClose", async () => {
    tickets.clear();
  });

  app.post("/api/stt/stream-ticket", async (req: FastifyRequest, reply) => {
    const token = extractToken(req);
    if (!token) return reply.code(401).send({ error: "device token required" });
    if (!sessionsFor()) return reply.code(501).send({ error: "Keine laufende Spracherkennung eingerichtet." });
    const result: SttStreamTicket | undefined = tickets.issue({ language: spokenLanguage((req.body as { language?: unknown } | null)?.language) });
    if (!result) return reply.code(503).send({ error: "Zu viele offene STT-Streams." });
    return reply.header("cache-control", "no-store").code(201).send(result);
  });

  app.get("/api/stt/stream", { websocket: true }, (browser, req) => {
    const query = req.query as { ticket?: unknown } | undefined;
    const ticket = tickets.consume(query?.ticket);
    if (!ticket) {
      browser.close(4401, "invalid or expired STT ticket");
      return;
    }
    const session = sessionsFor(ticket.language)?.open({
      send: (event) => sttPreviewEvent(browser, event),
      close: (code, reason) => browser.close(code, reason),
    });
    if (!session) {
      browser.close(1013, "too many STT streams");
      return;
    }
    browser.on("message", (raw, isBinary) => session.receive(() => (isBinary ? audioCommand(raw) : textCommand(raw))));
    browser.on("close", () => session.close());
  });
}
