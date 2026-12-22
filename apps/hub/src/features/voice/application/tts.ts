/**
 * EPIC-P112 T112.144: TTS-Use Cases — Auskunft über die Sonde, Vorlesen über die FIFO-Warteschlange.
 * Audio ist transient: keine Events, kein JSONL, keine Blobs (K5).
 */
import type { TtsStatusResponse } from "@ancientvoid/contracts";
import { ttsUpstreamLanguage } from "../domain/tts.ts";
import { makeTtsProbe } from "./probe.ts";
import type { Clock, TtsClient, TtsSettings, VoiceHttp } from "./ports.ts";
import type { TtsSpeech, TtsUseCases } from "./api.ts";
import { TtsQueue, TtsQueueFullError } from "./tts-queue.ts";

export interface TtsUseCasesDeps {
  tts: TtsClient;
  http: VoiceHttp;
  clock: Clock;
  settings: TtsSettings;
}

export function createTtsUseCases(deps: TtsUseCasesDeps): TtsUseCases {
  const probe = makeTtsProbe(() => deps.settings.ttsView().url ?? undefined, { http: deps.http, clock: deps.clock });
  const queue = new TtsQueue();
  return {
    async status(): Promise<TtsStatusResponse> {
      const cfg = deps.settings.ttsView();
      if (!cfg.url) return { available: false, reason: "Sprachausgabe nicht eingerichtet — TTS-URL in den Einstellungen eintragen" };
      const check = await probe.check();
      if (!check.ok) return { available: false, reason: "Sprachausgabedienst nicht erreichbar", checkedMsAgo: check.ageMs };
      return { available: true, ...(cfg.engine ? { engine: cfg.engine } : {}), language: cfg.language, checkedMsAgo: check.ageMs };
    },
    async speak(text, target): Promise<TtsSpeech> {
      try {
        const wav = await queue.run(() => deps.tts.synthesize({ url: target.url, text, speed: target.speed, language: ttsUpstreamLanguage(target.language), timeoutMs: target.timeoutMs }));
        return { ok: true, wav };
      } catch (err) {
        if (err instanceof TtsQueueFullError) return { ok: false, reason: "queue-full" };
        // Eine gescheiterte Synthese ist bessere Evidenz als eine Sekunden-alte
        // GET-Probe — der Cache darf danach nicht weiter „verfügbar" behaupten.
        probe.invalidate();
        return { ok: false, reason: "upstream", detail: err instanceof Error ? err.message.slice(0, 80) : "Fehler" };
      }
    },
  };
}
