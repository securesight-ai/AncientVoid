/**
 * EPIC-P112 T112.144: reine Regeln der Spracherkennung (whisper.cpp, Streaming, Kiosk).
 */

/** BUG-0214: whisper.cpp antwortet auf `/health` neben `/inference`; andere Erkennungen
 *  haben diesen Pfad nicht — dann reicht jede Antwort als Lebenszeichen. */
export function sttHealthUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname;
    u.pathname = path.endsWith("/inference") ? `${path.slice(0, -"/inference".length)}/health` : "/health";
    u.search = "";
    return u.toString();
  } catch {
    return "";
  }
}

/** 16 kHz mono 16 bit: Bytes nach dem 44-Byte-Header / 32000 = Sekunden. */
export function wavAudioMs(wavBytes: number): number {
  return Math.max(0, Math.round(((wavBytes - 44) / 32_000) * 1000));
}

/** Whisper antwortet mit Zeilenumbrüchen und Mehrfach-Leerzeichen — der Satz kommt sauber zurück. */
export function tidyTranscript(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/** Die Streaming-Erkennung will `de-DE`; jede andere Angabe bleibt, wie sie ist. */
export function streamLanguage(language: string): string {
  return language === "de" ? "de-DE" : language;
}

/** Die Sprache der Oberfläche, in der jemand spricht; alles andere entscheidet die Einrichtung. */
export const spokenLanguage = (value: unknown): "de" | "en" | undefined => (value === "de" || value === "en" ? value : undefined);

const MAX_KIOSK_AUDIO_BYTES = 1024 * 1024;
const KIOSK_AUDIO_TYPES: Record<string, true> = { "audio/wav": true, "audio/webm": true, "audio/ogg": true, "audio/mp4": true };

export type KioskRecording = { ok: true; language: "de" | "en" } | { ok: false; issue: "language" | "size" | "type" };

/** Kiosk-Begleiter: Sprache muss `de`/`en` sein, höchstens 1 MiB, ein bekanntes Audioformat — in dieser Reihenfolge. */
export function kioskRecording(requested: unknown, bytes: number, mime: string): KioskRecording {
  if (requested !== "de" && requested !== "en") return { ok: false, issue: "language" };
  if (bytes > MAX_KIOSK_AUDIO_BYTES) return { ok: false, issue: "size" };
  if (!Object.hasOwn(KIOSK_AUDIO_TYPES, mime.split(";", 1)[0]?.trim().toLowerCase() ?? "")) return { ok: false, issue: "type" };
  return { ok: true, language: requested };
}
