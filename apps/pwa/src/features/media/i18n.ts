/**
 * Feature-Texte Media — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tMedia(key): Schlüssel geprüft vom Compiler. tMediaDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "media.allow_cloud": "Cloud (Gemini) erlauben",
  "media.analyze_video": "Video analysieren",
  "media.automatic": "automatisch",
  "media.chapters": "Kapitel",
  "media.choose_file": "Datei wählen",
  "media.description_open": "Beschreibung (",
  "media.embed_link_label": "Album-, Track- oder Playlist-Link",
  "media.embed_no_embed": "kein Embed für diese Seite — Album, Track oder Playlist einfügen",
  "media.embed_show": "einbetten",
  "media.english": "Englisch",
  "media.games_placeholder":
    "Games sind über die Tab-Registry angemeldet — hier landet später ein eigener Tab.",
  "media.german": "Deutsch",
  "media.hub_area": "Medien-Hub",
  "media.image_at": "Bild bei",
  "media.image_loading": "Bild lädt…",
  "media.keyframes": "Schlüsselbilder (",
  "media.language": "Sprache",
  "media.left_hub": "Hat den Hub verlassen:",
  "media.may_err": ", kann irren):",
  "media.mini_open": "zum Player-Reiter",
  "media.new_session": "neuer Session",
  "media.no_audio_out": "kein Audioausgang",
  "media.no_gemini":
    "Ohne Gemini-Schlüssel (Einstellungen) bleibt alles lokal; Bilder werden dann nur per OCR gelesen.",
  "media.no_transcript": "kein Transkript",
  "media.not_available": "nicht verfügbar",
  "media.not_loaded": "lädt nicht",
  "media.not_supported": "von cliamp nicht gemeldet",
  "media.nothing_playing": "Nichts wird abgespielt",
  "media.now_playing": "Läuft gerade",
  "media.open_external": "extern öffnen",
  "media.paste_button": "Einfügen und abspielen",
  "media.paste_failed": "fehlgeschlagen",
  "media.paste_history": "Letzte Einfügungen",
  "media.paste_ok": "eingefügt",
  "media.paste_placeholder": "YouTube-URL einfügen",
  "media.player_running": "Player läuft",
  "media.player_starting": "Player startet…",
  "media.player_unavailable": "Player nicht verfügbar",
  "media.queue": "Warteschlange",
  "media.queue_empty": "Warteschlange leer",
  "media.radio": "Radio",
  "media.search_play": "Suchen und abspielen",
  "media.search_title": "Titel oder Interpret · YouTube Music",
  "media.source_help": "YouTube-Link einfügen oder eine lokale Video- oder Audiodatei wählen.",
  "media.summary_unloadable": "Zusammenfassung nicht ladbar:",
  "media.tab_games": "Spiele",
  "media.tab_player": "Player",
  "media.tab_streaming": "Streaming",
  "media.tab_youtube": "YouTube",
  "media.target_session": "Ziel-Session",
  "media.text_in_image": "Text im Bild:",
  "media.transcript": "Transkript",
  "media.transport_next": "Nächster Titel",
  "media.transport_pause": "Pause",
  "media.transport_play": "Wiedergabe",
  "media.transport_prev": "Vorheriger Titel",
  "media.transport_stop": "Stopp",
  "media.use_as_attachment": "Als Anhang verwenden in",
  "media.use_in_session": "In Session verwenden",
  "media.video_file": "Videodatei",
  "media.video_link": "Video-Link",
  "media.visualizer": "Visualizer",
  "media.volume": "Lautstärke",
  "media.volume_down": "leiser",
  "media.volume_up": "lauter",
  "media.youtube_link": "YouTube-Link",
} as const;

const en: Record<keyof typeof de, string> = {
  "media.allow_cloud": "Allow cloud (Gemini)",
  "media.analyze_video": "Analyze video",
  "media.automatic": "automatic",
  "media.chapters": "Chapters",
  "media.choose_file": "Choose file",
  "media.description_open": "Description (",
  "media.embed_link_label": "Album, track, or playlist link",
  "media.embed_no_embed": "no embed for this page — add an album, track, or playlist link",
  "media.embed_show": "embed",
  "media.english": "English",
  "media.games_placeholder":
    "Games are registered in the tab registry — a dedicated tab lands here later.",
  "media.german": "German",
  "media.hub_area": "Media hub",
  "media.image_at": "Image at ",
  "media.image_loading": "Image loading…",
  "media.keyframes": "Keyframes (",
  "media.language": "Language",
  "media.left_hub": "Has left the hub:",
  "media.may_err": ", may err): ",
  "media.mini_open": "open the player tab",
  "media.new_session": "new session",
  "media.no_audio_out": "no audio output",
  "media.no_gemini":
    "Without a Gemini key (settings) everything stays local; images are then only read via OCR.",
  "media.no_transcript": "no transcript",
  "media.not_available": "not available",
  "media.not_loaded": "not loading",
  "media.not_supported": "not reported by cliamp",
  "media.nothing_playing": "Nothing is playing",
  "media.now_playing": "Now playing",
  "media.open_external": "open externally",
  "media.paste_button": "Paste and play",
  "media.paste_failed": "failed",
  "media.paste_history": "Recent pastes",
  "media.paste_ok": "pasted",
  "media.paste_placeholder": "Paste YouTube URL",
  "media.player_running": "Player running",
  "media.player_starting": "Player starting…",
  "media.player_unavailable": "Player unavailable",
  "media.queue": "Queue",
  "media.queue_empty": "Queue is empty",
  "media.radio": "Radio",
  "media.search_play": "Search and play",
  "media.search_title": "Title or artist · YouTube Music",
  "media.source_help": "Paste a YouTube link or select a local video or audio file.",
  "media.summary_unloadable": "Summary not loadable: ",
  "media.tab_games": "Games",
  "media.tab_player": "Player",
  "media.tab_streaming": "Streaming",
  "media.tab_youtube": "YouTube",
  "media.target_session": "Target session",
  "media.text_in_image": "Text in image: ",
  "media.transcript": "Transcript ",
  "media.transport_next": "Next track",
  "media.transport_pause": "Pause",
  "media.transport_play": "Play",
  "media.transport_prev": "Previous track",
  "media.transport_stop": "Stop",
  "media.use_as_attachment": "Use as attachment in",
  "media.use_in_session": "Use in session",
  "media.video_file": "Video file",
  "media.video_link": "Video link",
  "media.visualizer": "Visualizer",
  "media.volume": "Volume",
  "media.volume_down": "volume down",
  "media.volume_up": "volume up",
  "media.youtube_link": "YouTube link",
};

const catalogs = { de, en };

export type MediaI18nKey = keyof typeof de;
export type MediaI18nPattern = `media.${string}`;

export function tMedia(key: MediaI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tMediaDynamic(key: MediaI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
