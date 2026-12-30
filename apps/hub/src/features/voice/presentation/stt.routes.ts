import type { FastifyInstance } from "fastify";
import type { SttUseCases } from "../application/api.ts";
import { kioskRecording, spokenLanguage } from "../domain/stt.ts";
import { registerSttStreamRoutes } from "./stt-stream.ts";
import { registerSttEngineRoutes } from "./stt-engine.routes.ts";

/**
 * T10.2 (ADR-0028): local speech-to-text. The phone records (push to talk),
 * the hub converts to 16 kHz mono WAV and asks a whisper.cpp-compatible
 * server on our own hardware — no audio leaves the tailnet. The text comes
 * back editable; nothing is sent or executed from here.
 * EPIC-P112 T112.144: translation only — ffmpeg, fetch, the probe and every limit live in
 * infrastructure/application/domain.
 */
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const KIOSK_ERRORS = {
  language: { code: 400, error: "Kiosk-Sprache muss de oder en sein." },
  size: { code: 413, error: "Kiosk-Aufnahme zu groß." },
  type: { code: 415, error: "Kiosk-Audioformat nicht unterstützt." },
} as const;

/** `stt` kommt aus der Composition (`voice.stt(cfg, projects)`) — ohne Config meldet es sich als nicht eingerichtet. */
export function registerSttRoutes(app: FastifyInstance, stt: SttUseCases): void {
  app.get("/api/stt", async () => stt.status());

  registerSttStreamRoutes(app, (language) => stt.dictation()?.streams(language));
  registerSttEngineRoutes(app, stt);

  app.register(async (scope) => {
    scope.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: MAX_AUDIO_BYTES }, (_req, body, done) => done(null, body));
    scope.post("/api/stt", { bodyLimit: MAX_AUDIO_BYTES }, async (req, reply) => {
      const dictation = stt.dictation();
      if (!dictation) return reply.code(501).send({ error: "Keine eigene Spracherkennung eingerichtet." });
      const body = req.body as Buffer | undefined;
      if (!body || !Buffer.isBuffer(body) || body.length < 100) return reply.code(400).send({ error: "Keine Aufnahme." });
      const mime = String(req.headers["content-type"] ?? "");
      let language = spokenLanguage(req.headers["x-av-language"]);
      if (req.kioskCompanion) {
        const kiosk = kioskRecording(req.headers["x-av-kiosk-language"], body.length, mime);
        if (!kiosk.ok) {
          const failure = KIOSK_ERRORS[kiosk.issue];
          return reply.code(failure.code).send({ error: failure.error });
        }
        language = kiosk.language;
      }
      const result = await dictation.transcribe(body, mime, language);
      if (!result.ok) {
        const error = result.stage === "convert"
          ? `Aufnahme nicht lesbar (${result.detail})`
          : `Spracherkennung nicht erreichbar (${result.detail}) — bitte tippen.`;
        return reply.code(result.stage === "convert" ? 422 : 502).send({ error });
      }
      return { text: result.text, engine: result.engine, audioMs: result.audioMs, convertMs: result.convertMs, latencyMs: result.latencyMs };
    });
  });
}
