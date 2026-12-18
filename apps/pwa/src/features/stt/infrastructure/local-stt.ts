import type { SttHub } from "./api.ts";
import type { LocalTranscript } from "../application/ports.ts";
import { LocalSttStream } from "./stt-stream.ts";

/**
 * T10.2 (ADR-0028): push to talk, recognised on our own hardware. The
 * phone records, the hub transcribes (whisper.cpp) — no audio to a cloud.
 * Without a local recogniser the app says so and uses the browser's.
 */
type SttStatus = { available: boolean; engine?: string; streaming?: boolean };

/** Die Auskunft über die eigene Erkennung gehört der Instanz (T112.127), nicht dem Modul. */
export function createLocalStt(hub: SttHub) {
  let status: Promise<SttStatus> | null = null;
  const sttStatus = (): Promise<SttStatus> => (status ??= hub.stt().catch(() => ({ available: false })));
  /** BUG-0214: die Auskunft darf nicht für alle Zeiten gemerkt bleiben. Nach einem lokalen
   *  Ausfall holt die App sie neu — das nächste Drücken nimmt dann von selbst die
   *  Browser-Erkennung, wenn die eigene nicht mehr erreichbar ist. */
  const refreshSttStatus = (): Promise<SttStatus> => (status = hub.stt().catch(() => ({ available: false })));
  return { sttStatus, refreshSttStatus, createRecorder: () => new LocalRecorder(hub, sttStatus) };
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * BUG-0177: Diktat muss auch nach einer Minute und nach fünf noch laufen. Vorher
 * 60 s — wer länger sprach, dessen Aufnahme endete still. 15 Minuten sind die
 * Obergrenze (Opus im MediaRecorder braucht dafür gut 3 MB, die Hub-Grenze liegt
 * bei 8 MB Audio). Beim Erreichen wird ganz normal gestoppt und transkribiert.
 */
const MAX_RECORDING_MS = 15 * 60_000;

class LocalRecorder {
  constructor(
    private readonly hub: SttHub,
    private readonly statusOf: () => Promise<SttStatus>,
  ) {}

  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private liveStt: LocalSttStream | null = null;
  private liveStart: Promise<void> | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the person tapped "stop" — K6 counts from here (speech end). */
  stoppedAt = 0;

  async start(onAutoStop: () => void, callbacks: { onPartial?: (text: string) => void; onStreamError?: (message: string) => void } = {}): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true } });
    const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported?.(m));
    this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.recorder.ondataavailable = (e) => e.data.size > 0 && this.chunks.push(e.data);
    this.recorder.start(250);
    this.timer = setTimeout(onAutoStop, MAX_RECORDING_MS);
    if ((await this.statusOf()).streaming) {
      this.liveStt = new LocalSttStream(this.hub, callbacks.onPartial ?? (() => undefined), callbacks.onStreamError ?? (() => undefined));
      this.liveStart = this.liveStt.start(this.stream);
      void this.liveStart.catch(() => undefined);
    }
  }

  stop(): Promise<Blob> {
    this.stoppedAt = performance.now();
    if (this.timer) clearTimeout(this.timer);
    const rec = this.recorder;
    return new Promise((resolve) => {
      if (!rec || rec.state === "inactive") return resolve(new Blob(this.chunks));
      rec.onstop = () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        resolve(new Blob(this.chunks, { type: rec.mimeType || "audio/webm" }));
      };
      rec.stop();
    });
  }

  /** The microphone track — "ended" when the device or permission goes away. */
  track(): MediaStreamTrack | undefined {
    return this.stream?.getAudioTracks()[0];
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    try {
      this.recorder?.stop();
    } catch {
      // already stopped
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.liveStt?.cancel();
  }

  async transcribe(blob: Blob): Promise<LocalTranscript> {
    if (this.liveStt && this.liveStart) {
      try {
        await this.liveStart;
        const result = await this.liveStt.finish();
        return { ...result, k6Ms: Math.round(performance.now() - this.stoppedAt) };
      } catch {
        // Keep the original local full-clip route as an explicit fallback.
      }
    }
    return transcribe(this.hub, blob, this.stoppedAt);
  }
}

async function transcribe(hub: SttHub, blob: Blob, stoppedAt: number): Promise<LocalTranscript> {
  const r = await hub.transcribe(blob);
  return { text: r.text, engine: r.engine, serverMs: r.latencyMs, k6Ms: Math.round(performance.now() - stoppedAt) };
}
