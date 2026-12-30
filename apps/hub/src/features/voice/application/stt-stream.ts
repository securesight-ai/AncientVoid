/**
 * EPIC-P112 T112.144: ein Diktat als Sitzung — Grenzen, Timer und Ereignisse zur PWA.
 * Der Upstream-Client (infrastructure) meldet nur, was der Dienst sagt.
 */
import {
  STT_STREAM_MAX_ACTIVE,
  STT_STREAM_MAX_AUDIO_BYTES,
  STT_STREAM_MAX_AUDIO_SECONDS,
  STT_STREAM_MAX_EVENT_BYTES,
  STT_STREAM_MAX_TEXT_BYTES,
  type SttStreamEvent,
} from "@ancientvoid/contracts";
import type { SttStreamClient, SttStreamConnection, SttStreamTarget, Timers, TimerHandle } from "./ports.ts";

export type SttStreamingConfig = SttStreamTarget & { engine: string };

/** Was das Diktat der PWA darf: senden und schliessen — Frames und Backpressure liegen bei presentation. */
interface SttStreamBrowser {
  send(event: SttStreamEvent): void;
  close(code: number, reason: string): void;
}

/** Dekodierte Nachricht der PWA; die Sitzung entscheidet in fester Reihenfolge (fertig → offen → Inhalt). */
export type SttStreamCommand =
  | { type: "audio"; chunk: Uint8Array }
  | { type: "finish" }
  | { type: "cancel" }
  | { type: "invalid" }
  | { type: "unknown" };

interface SttStreamSession {
  /** `read` dekodiert den Rahmen erst, wenn die Sitzung ihn verarbeitet — Reihenfolge fertig → offen → Inhalt. */
  receive(read: () => SttStreamCommand): void;
  /** Die PWA hat die Verbindung geschlossen. */
  close(): void;
}

export interface SttStreamSessions {
  /** Kein Platz mehr (STT_STREAM_MAX_ACTIVE) → undefined; die Sitzung gibt ihren Platz beim Aufräumen frei. */
  open(browser: SttStreamBrowser): SttStreamSession | undefined;
}

export interface SttStreamSessionsDeps {
  client: SttStreamClient;
  timers: Timers;
}

const NOT_READY = "Lokale Streaming-Erkennung ist noch nicht bereit.";
const STREAM_LIMIT = `Sprachaufnahme überschritt die Streamgrenze von ${STT_STREAM_MAX_AUDIO_SECONDS} Sekunden.`;

class Dictation implements SttStreamSession {
  private readonly timers: Timers;
  private readonly engine: string;
  private readonly browser: SttStreamBrowser;
  private readonly release: () => void;
  private readonly upstream: SttStreamConnection;
  private audioBytes = 0;
  private transcriptBytes = 0;
  private finished = false;
  private cleaned = false;
  private hardStop: TimerHandle | undefined;

  constructor(deps: SttStreamSessionsDeps, config: SttStreamingConfig, browser: SttStreamBrowser, release: () => void) {
    this.timers = deps.timers;
    this.engine = config.engine;
    this.browser = browser;
    this.release = release;
    this.upstream = deps.client.open(config, {
      ready: () => this.onReady(),
      delta: (text) => this.onDelta(text),
      preview: (text) => this.onPreview(text),
      final: (text) => this.onFinal(text),
      failure: (message) => this.fail(message),
      closed: () => this.cleanup(),
    });
  }

  receive(read: () => SttStreamCommand): void {
    if (this.finished) return;
    if (!this.upstream.isOpen()) return this.fail(NOT_READY);
    const command = read();
    switch (command.type) {
      case "audio":
        return this.forward(command.chunk);
      case "finish":
        this.finished = true;
        this.upstream.commit();
        // The final transcript is still expected after a finish signal.
        this.finished = false;
        return;
      case "cancel":
        this.finished = true;
        this.cleanup();
        this.browser.close(1000, "recording cancelled");
        return;
      case "invalid":
        return this.fail("Ungültige Nachricht des Diktats.");
      default:
        return this.fail("Unbekannte Nachricht des Diktats.");
    }
  }

  close(): void {
    this.cleanup();
  }

  private forward(chunk: Uint8Array): void {
    this.audioBytes += chunk.length;
    if (chunk.length === 0 || chunk.length % 2 !== 0 || this.audioBytes > STT_STREAM_MAX_AUDIO_BYTES || !this.upstream.sendAudio(chunk)) {
      return this.fail(STREAM_LIMIT);
    }
  }

  private onReady(): void {
    this.browser.send({ type: "ready" });
    // Hard backstop for the whole utterance (BUG-0215): not an inactivity timer —
    // it fires while audio is still flowing, so it must match the byte bound above.
    this.hardStop = this.timers.set(
      () => this.fail(`Sprachaufnahme dauerte länger als ${STT_STREAM_MAX_AUDIO_SECONDS} Sekunden.`),
      STT_STREAM_MAX_AUDIO_SECONDS * 1_000,
    );
  }

  private onDelta(text: string): void {
    this.transcriptBytes += Buffer.byteLength(text);
    if (this.transcriptBytes > STT_STREAM_MAX_TEXT_BYTES || Buffer.byteLength(JSON.stringify({ type: "partial", text })) > STT_STREAM_MAX_EVENT_BYTES) {
      return this.fail("Das Teiltranskript überschritt die Textgrenze.");
    }
    if (text) this.browser.send({ type: "partial", text });
  }

  private onPreview(text: string): void {
    if (Buffer.byteLength(text) > STT_STREAM_MAX_TEXT_BYTES) return this.fail("Das Teiltranskript überschritt die Textgrenze.");
    this.browser.send({ type: "partial", text, replace: true });
  }

  private onFinal(text: string): void {
    const trimmed = text.trim();
    if (Buffer.byteLength(text) > STT_STREAM_MAX_TEXT_BYTES || Buffer.byteLength(JSON.stringify({ type: "final", text: trimmed, engine: this.engine })) > STT_STREAM_MAX_EVENT_BYTES) {
      return this.fail("Das Endtranskript überschritt die Textgrenze.");
    }
    this.finished = true;
    this.browser.send({ type: "final", text: trimmed, engine: this.engine });
    this.browser.close(1000, "transcription complete");
    this.cleanup();
  }

  private fail(message: string): void {
    if (this.finished) return;
    this.finished = true;
    this.browser.send({ type: "error", message });
    this.browser.close(1011, "local STT stream failed");
    this.cleanup();
  }

  private cleanup(): void {
    if (this.cleaned) return;
    this.cleaned = true;
    this.release();
    this.timers.clear(this.hardStop);
    this.upstream.close();
  }
}

export function createSttStreamSessions(deps: SttStreamSessionsDeps, config: SttStreamingConfig): SttStreamSessions {
  let active = 0;
  return {
    open(browser) {
      if (active >= STT_STREAM_MAX_ACTIVE) return undefined;
      active += 1;
      return new Dictation(deps, config, browser, () => {
        active = Math.max(0, active - 1);
      });
    },
  };
}
