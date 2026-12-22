/**
 * EPIC-P112 T112.144: Client der Streaming-Erkennung (T12.10, ADR-0032) — WebSocket-Protokoll,
 * Schlüsseldatei und Öffnen-Timeout. Grenzen und Ereignisse zur PWA entscheidet die Sitzung (application).
 */
import { STT_STREAM_MAX_BUFFERED_BYTES } from "@ancientvoid/contracts";
import WebSocket, { type RawData } from "ws";
import type { SttStreamClient, SttStreamSink, SttStreamTarget, Timers, TimerHandle, VoiceIo } from "../application/ports.ts";

const OPENING_TIMEOUT_MS = 10_000;

interface UpstreamEvent {
  type?: unknown;
  delta?: unknown;
  transcript?: unknown;
}

function parseRaw(raw: RawData): string {
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

export function createSttStreamClient(deps: { io: VoiceIo; timers: Timers }): SttStreamClient {
  return {
    open(target: SttStreamTarget, sink: SttStreamSink) {
      let socket: WebSocket | undefined;
      let opening: TimerHandle | undefined;
      // Local close or final delivered: an upcoming `close` is expected, not an interruption.
      let ending = false;
      const endOpening = (): void => {
        deps.timers.clear(opening);
        opening = undefined;
      };
      void (async () => {
        try {
          const apiKey = target.apiKeyFile ? (await deps.io.readFileUtf8(target.apiKeyFile)).split("\n")[0]?.trim() : undefined;
          if (target.apiKeyFile && !apiKey) throw new Error("key unavailable");
          const speechContext = await target.speechContext();
          if (ending) return;
          const headers = apiKey ? { authorization: `Bearer ${apiKey}` } : undefined;
          const upstream = new WebSocket(target.url, { ...(headers ? { headers } : {}), maxPayload: STT_STREAM_MAX_BUFFERED_BYTES });
          socket = upstream;
          upstream.once("open", () => {
            if (ending) {
              upstream.close();
              return;
            }
            upstream.send(JSON.stringify({ type: "session.update", session: {
              sample_rate: 16_000,
              language: target.language,
              endpointing_ms: target.endpointingMs,
              ...(speechContext.length ? { speech_contexts: [{ phrases: speechContext, boost: 2 }] } : {}),
            } }));
          });
          opening = deps.timers.set(() => sink.failure("Lokale Streaming-Erkennung antwortet nicht."), OPENING_TIMEOUT_MS);
          upstream.on("open", endOpening);
          upstream.on("message", (raw, isBinary) => {
            if (isBinary) return sink.failure("Unbekannte Antwort der lokalen Streaming-Erkennung.");
            let event: UpstreamEvent | null;
            try {
              event = JSON.parse(parseRaw(raw)) as UpstreamEvent;
            } catch {
              return sink.failure("Ungültige Antwort der lokalen Streaming-Erkennung.");
            }
            // BUG-0439: `JSON.parse("null")` wirft nicht; `event.type` darunter tat es sonst im Listener.
            if (event === null) return sink.failure("Ungültige Antwort der lokalen Streaming-Erkennung.");
            switch (event.type) {
              case "session.created":
                return;
              case "session.updated":
                return sink.ready();
              case "conversation.item.input_audio_transcription.delta":
                if (typeof event.delta !== "string") return sink.failure("Ungültiges Teiltranskript der lokalen Erkennung.");
                return sink.delta(event.delta);
              case "conversation.item.input_audio_transcription.completed":
                if (typeof event.transcript !== "string") return sink.failure("Ungültiges Endtranskript der lokalen Erkennung.");
                ending = true;
                return sink.final(event.transcript);
              case "input_audio_buffer.committed":
              case "input_audio_buffer.cleared":
                return;
              default:
                return sink.failure("Unbekannte Antwort der lokalen Streaming-Erkennung.");
            }
          });
          upstream.on("error", () => sink.failure("Lokale Streaming-Erkennung ist nicht erreichbar."));
          upstream.on("close", () => {
            endOpening();
            if (!ending) sink.failure("Verbindung zur lokalen Streaming-Erkennung wurde unterbrochen.");
            sink.closed();
          });
        } catch {
          sink.failure("Lokale Streaming-Erkennung konnte nicht gestartet werden.");
        }
      })();
      return {
        isOpen: () => socket?.readyState === WebSocket.OPEN,
        sendAudio: (chunk) => {
          const open = socket;
          if (!open || open.readyState !== WebSocket.OPEN) return false;
          if (open.bufferedAmount + chunk.length > STT_STREAM_MAX_BUFFERED_BYTES) return false;
          open.send(chunk);
          return true;
        },
        commit: () => socket?.send(JSON.stringify({ type: "input_audio_buffer.commit" })),
        close: () => {
          ending = true;
          endOpening();
          if (socket && socket.readyState !== WebSocket.CLOSED) socket.close();
        },
      };
    },
  };
}
