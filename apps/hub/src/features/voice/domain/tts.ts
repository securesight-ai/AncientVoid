/**
 * EPIC-P112 T112.144: reine Regeln der Sprachausgabe (pocket-tts hinter dem Hub-Proxy).
 */
import { TTS_TIMEOUT_MS, type TtsSettingsView } from "@ancientvoid/contracts";

/** Hivemind `/tts` speaks `"German"|"English"` — our settings say `de`/`en`. */
export function ttsUpstreamLanguage(language: "de" | "en"): "German" | "English" {
  return language === "en" ? "English" : "German";
}

export interface TtsSpeechTarget {
  url: string;
  speed: number;
  language: "de" | "en";
  timeoutMs: number;
}

/** Was ein Vorlesen braucht: ohne URL nichts; eine Timeout-Angabe von 0 oder weniger fällt auf den Standard. */
export function ttsSpeechTarget(view: TtsSettingsView): TtsSpeechTarget | undefined {
  if (!view.url) return undefined;
  return { url: view.url, speed: view.speed, language: view.language, timeoutMs: view.timeoutMs > 0 ? view.timeoutMs : TTS_TIMEOUT_MS };
}
