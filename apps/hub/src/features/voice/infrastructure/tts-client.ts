/**
 * EPIC-P112 T112.144: pocket-tts hinter dem Hub-Proxy (EPIC-P75, ADR-0097) — multipart-POST, WAV-Bytes zurück.
 */
import type { TtsClient, VoiceHttp } from "../application/ports.ts";

export function createTtsClient(deps: { http: VoiceHttp }): TtsClient {
  return {
    async synthesize({ url, text, speed, language, timeoutMs }) {
      // BUG-0254: der reale TTS-Dienst (pocket-tts, `POST /tts`) spricht
      // multipart/form-data und antwortet mit WAV-Bytes — ein JSON-Body
      // wird mit 422 abgewiesen. fetch setzt den Content-Type mit Boundary.
      const form = new FormData();
      form.set("text", text);
      form.set("speed", String(speed));
      form.set("language", language);
      const res = await deps.http(url, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`TTS ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
