/**
 * Feature-Texte Stt — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tStt(key): Schlüssel geprüft vom Compiler. tSttDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "stt.already_running": "läuft schon",
  "stt.appended_manual": "angehängt — das Feld war von Hand geändert",
  "stt.backpressure":
    "Audio-Rückstau im Live-Diktat; die Aufnahme bleibt lokal bis zum Stopp.",
  "stt.bad_answer": "Ungültige Antwort der lokalen Live-Erkennung.",
  "stt.browser_no_speech": "Dieser Browser bietet keine Spracherkennung.",
  "stt.browser_recognition":
    "Browser-Erkennung — läuft meist über einen Cloud-Dienst des Browsers",
  "stt.clipboard_only": "· nur Zwischenablage",
  "stt.clipboard_only_nofield": "nur Zwischenablage — kein fokussiertes Feld",
  "stt.dictation_meta": "Diktat · {s} s",
  "stt.fallback_browser":
    "{reason} — eigene Erkennung nicht erreichbar; beim nächsten Drücken übernimmt die Browser-Erkennung.",
  "stt.inserted": "eingefügt",
  "stt.limit_15min": "15-Minuten-Grenze erreicht — Diktat wird abgeschlossen.",
  "stt.live_dropped": "Live-Erkennung wurde getrennt.",
  "stt.live_dropped_check":
    "Live-Erkennung wurde getrennt; nach Stopp wird die lokale Aufnahme geprüft.",
  "stt.live_no_start": "Live-Erkennung konnte nicht gestartet werden.",
  "stt.live_no_start_check":
    "Live-Erkennung startet nicht; nach Stopp wird die lokale Aufnahme geprüft.",
  "stt.live_unreachable_check":
    "Live-Erkennung nicht erreichbar; nach Stopp wird die lokale Aufnahme geprüft.",
  "stt.locked_reco":
    "Bildschirm gesperrt — Aufnahme läuft weiter, solange der Browser das Mikro hält.",
  "stt.meta_local": "lokal · {engine} · {s} s",
  "stt.mic_denied": "Mikrofon-Zugriff verweigert.",
  "stt.mic_lost": "Aufnahme abgebrochen — Mikrofon nicht mehr verfügbar.",
  "stt.mic_not_found": "Kein Mikrofon gefunden.",
  "stt.needs_streaming_asr":
    "Live-Wörter brauchen ein streamendes ASR am Hub (stt.streaming) — der Text erscheint hier nach dem Stoppen.",
  "stt.no_16k": "Das Gerät kann Audio nicht lokal auf 16 kHz verarbeiten.",
  "stt.no_field_focus":
    "Kein Eingabefeld fokussiert — Text nicht eingefügt (Zwischenablage ebenfalls fehlgeschlagen).",
  "stt.no_live_preview": "Live-Vorschau nicht verfügbar",
  "stt.no_stream_device": "Dieses Gerät unterstützt kein lokales Streaming-Diktat.",
  "stt.none_again_kept": "wieder nichts erkannt — Aufnahme bleibt gemerkt",
  "stt.nothing_heard":
    "Nichts gehört — bitte näher ans Mikrofon sprechen oder länger am Stück diktieren.",
  "stt.nothing_recognized": "nichts erkannt",
  "stt.nothing_retry": "Nichts erkannt — nochmal versuchen.",
  "stt.overloaded": "Live-Erkennung ist überlastet; die Aufnahme bleibt lokal bis zum Stopp.",
  "stt.rec_cancelled": "Aufnahme abgebrochen.",
  "stt.recognition": "Erkennung",
  "stt.recognition_failed": "Spracherkennung fehlgeschlagen.",
  "stt.recording_gone": "Aufnahme ist nicht mehr da",
  "stt.replaced": "ersetzt",
  "stt.rerecognize_failed": "Neu-Erkennung fehlgeschlagen",
  "stt.restarted": "× neu gestartet — nichts verloren",
  "stt.restarted_n": "{n}× neu gestartet",
  "stt.restarted_out":
    "Erkennung wurde {n} Mal neu gestartet — bitte in kuerzeren Abschnitten diktieren.",
  "stt.stops_typing": "— erneut tippen stoppt",
  "stt.unreachable_now": "{reason} — eigene Erkennung ist gerade nicht erreichbar.",
  "stt.voice_source": "Quelle der Spracheingabe",
  "stt.word_for_word": "Wort-für-Wort (Vorschau, wird nicht ausgeführt)",
} as const;

const en: Record<keyof typeof de, string> = {
  "stt.already_running": "already running",
  "stt.appended_manual": "appended — the field was edited by hand",
  "stt.backpressure":
    "Audio backpressure in live dictation; the recording stays local until stop.",
  "stt.bad_answer": "Invalid answer from the local live recognition.",
  "stt.browser_no_speech": "This browser offers no speech recognition.",
  "stt.browser_recognition":
    "Browser recognition — usually runs through a cloud service of the browser",
  "stt.clipboard_only": "· clipboard only",
  "stt.clipboard_only_nofield": "Clipboard only — no focused field",
  "stt.dictation_meta": "Dictation · {s} s",
  "stt.fallback_browser":
    "{reason} — own recognition not reachable; browser recognition takes over on the next press.",
  "stt.inserted": "inserted",
  "stt.limit_15min": "15-minute limit reached — finishing the dictation.",
  "stt.live_dropped": "Live recognition was disconnected.",
  "stt.live_dropped_check":
    "Live recognition was disconnected; after stop the local recording will be checked.",
  "stt.live_no_start": "Live recognition could not be started.",
  "stt.live_no_start_check":
    "Live recognition does not start; after stop the local recording will be checked.",
  "stt.live_unreachable_check":
    "Live recognition is not reachable; after stop the local recording will be checked.",
  "stt.locked_reco":
    "Screen locked — recording continues as long as the browser keeps the microphone.",
  "stt.meta_local": "Local · {engine} · {s} s",
  "stt.mic_denied": "Microphone access denied.",
  "stt.mic_lost": "Recording cancelled — microphone no longer available.",
  "stt.mic_not_found": "No microphone found.",
  "stt.needs_streaming_asr":
    "Live words need a streaming ASR on the hub (stt.streaming) — the text appears here after stopping.",
  "stt.no_16k": "This device cannot process audio locally at 16 kHz.",
  "stt.no_field_focus": "No input field focused — text not inserted (clipboard also failed).",
  "stt.no_live_preview": "Live preview unavailable",
  "stt.no_stream_device": "This device does not support local streaming dictation.",
  "stt.none_again_kept": "nothing recognized again — recording kept",
  "stt.nothing_heard":
    "Nothing heard — speak closer to the microphone or dictate in longer stretches.",
  "stt.nothing_recognized": "nothing recognized",
  "stt.nothing_retry": "Nothing recognized — try again.",
  "stt.overloaded": "Live recognition is overloaded; the recording stays local until stop.",
  "stt.rec_cancelled": "Recording cancelled.",
  "stt.recognition": "Recognition ",
  "stt.recognition_failed": "Speech recognition failed.",
  "stt.recording_gone": "recording is gone",
  "stt.replaced": "replaced",
  "stt.rerecognize_failed": "Re-recognition failed",
  "stt.restarted": "× restarted — nothing lost",
  "stt.restarted_n": "{n}× restarted",
  "stt.restarted_out":
    "Recognition restarted {n} times — please dictate in shorter stretches.",
  "stt.stops_typing": "— typing again stops",
  "stt.unreachable_now": "{reason} — own recognition is not reachable right now.",
  "stt.voice_source": "Voice input source",
  "stt.word_for_word": "Word-for-word (preview, not executed)",
};

const catalogs = { de, en };

export type SttI18nKey = keyof typeof de;
export type SttI18nPattern = `stt.${string}`;

export function tStt(key: SttI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tSttDynamic(key: SttI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
