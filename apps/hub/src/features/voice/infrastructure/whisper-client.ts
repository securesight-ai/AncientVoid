/**
 * EPIC-P112 T112.144: whisper.cpp-Kette — ffmpeg-Wandlung über VoiceIo, multipart-POST nach `/inference`.
 * T10.2 (ADR-0028): the hub converts to 16 kHz mono WAV and asks a whisper.cpp-compatible
 * server on our own hardware — no audio leaves the tailnet.
 */
import { join } from "node:path";
import type { Clock, VoiceHttp, VoiceIo, WhisperClient, WhisperRequest } from "../application/ports.ts";

export function createWhisperClient(deps: { io: VoiceIo; http: VoiceHttp; clock: Clock }): WhisperClient {
  return {
    async toWav(audio, mime) {
      if (mime.includes("wav") && audio.subarray(0, 4).toString() === "RIFF") return audio;
      const dir = await deps.io.mkdtemp(join(deps.io.tmpdir(), "ancientvoid-stt-"));
      try {
        const src = join(dir, "in");
        const out = join(dir, "out.wav");
        await deps.io.writeFile(src, audio);
        await deps.io.execFile("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", out], { timeoutMs: 30_000 });
        return await deps.io.readFile(out);
      } finally {
        await deps.io.rm(dir, { recursive: true, force: true });
      }
    },
    async transcribe(wav, request: WhisperRequest) {
      const boundary = `----ancientvoid${deps.clock.nowMs()}`;
      const field = (name: string, value: string) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
      const multipart = Buffer.concat([
        Buffer.from(
          field("response_format", "json") +
            field("language", request.language) +
            (request.prompt ? field("prompt", request.prompt) : "") +
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
        ),
        wav,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const res = await deps.http(request.url, {
        method: "POST",
        body: multipart,
        headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
        signal: AbortSignal.timeout(request.timeoutMs),
      });
      if (!res.ok) throw new Error(`STT ${res.status}`);
      return (await res.json()) as { text?: string };
    },
  };
}
