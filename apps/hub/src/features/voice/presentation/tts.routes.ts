import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { TTS_MAX_TEXT_BYTES, type TtsStatusResponse } from "@ancientvoid/contracts";
import type { TtsUseCases } from "../application/api.ts";
import type { TtsSettings } from "../application/ports.ts";
import { ttsSpeechTarget } from "../domain/tts.ts";

const ttsPatch = z.object({
  url: z.url().max(500).nullable().optional(),
  engine: z.string().trim().min(1).max(200).nullable().optional(),
  language: z.enum(["de", "en"]).nullable().optional(),
  speed: z.number().min(0.5).max(2).nullable().optional(),
  timeoutMs: z.number().int().min(1_000).max(600_000).nullable().optional(),
});

/**
 * EPIC-P75 (ADR-0097): Sprachausgabe als Hub-Proxy — die PWA ruft nie direkt den
 * TTS-Dienst auf (CORS, keine Policy-Stelle, keine ehrliche Verfügbarkeit).
 * Audio ist transient: keine Events, kein JSONL, keine Blobs (K5).
 * EPIC-P112 T112.144: translation only — probe, queue and the multipart POST live in
 * application/infrastructure.
 */
export function registerTtsRoutes(app: FastifyInstance, deps: { settings: TtsSettings; tts: TtsUseCases }): void {
  app.get("/api/tts", async (): Promise<TtsStatusResponse> => deps.tts.status());

  app.post("/api/tts", { bodyLimit: TTS_MAX_TEXT_BYTES * 2 }, async (req, reply) => {
    const target = ttsSpeechTarget(deps.settings.ttsView());
    if (!target) return reply.code(501).send({ error: "Keine Sprachausgabe konfiguriert — TTS-URL in den Einstellungen eintragen." });
    const body = z.object({ text: z.string() }).safeParse(req.body);
    if (!body.success || body.data.text.trim().length === 0) return reply.code(400).send({ error: "Kein Text zum Vorlesen." });
    if (Buffer.byteLength(body.data.text, "utf8") > TTS_MAX_TEXT_BYTES) {
      return reply.code(413).send({ error: `Text zu lang für die Sprachausgabe (max ${TTS_MAX_TEXT_BYTES} Bytes).` });
    }
    const speech = await deps.tts.speak(body.data.text, target);
    if (!speech.ok) {
      if (speech.reason === "queue-full") return reply.code(429).send({ error: "Sprachausgabe ausgelastet — gleich nochmal versuchen." });
      return reply.code(502).send({ error: `Sprachausgabe nicht erreichbar (${speech.detail})` });
    }
    return reply.type("audio/wav").send(speech.wav);
  });

  app.get("/api/settings/tts", async () => ({ tts: deps.settings.ttsView() }));

  app.put("/api/settings/tts", async (req, reply) => {
    const body = ttsPatch.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Ungültige Sprachausgabe-Einstellungen" });
    const p = body.data;
    if (p.url !== undefined) deps.settings.set("tts.url", p.url);
    if (p.engine !== undefined) deps.settings.set("tts.engine", p.engine);
    if (p.language !== undefined) deps.settings.set("tts.language", p.language);
    if (p.speed !== undefined) deps.settings.set("tts.speed", p.speed === null ? null : String(p.speed));
    if (p.timeoutMs !== undefined) deps.settings.set("tts.timeoutMs", p.timeoutMs === null ? null : String(p.timeoutMs));
    return { tts: deps.settings.ttsView() };
  });
}
