import { TTS_MAX_TEXT_BYTES } from "@ancientvoid/contracts";

/**
 * Chat-Fassade WP4 — Spracheingabe und Vorlesen, die Regeln ohne Gerät.
 *
 * Die Erkennung schreibt in die Eingabe, sie sendet nie von selbst. Der Text kommt
 * möglicherweise mit Satzzeichen und Leerzeichen; hier wird nur entschieden, wie er an
 * einen bestehenden Entwurf gehängt wird, ohne zwei Wörter zu verkleben.
 */
export type ChatSpeechIssue = "unsupported" | "denied" | "unavailable" | "failed";

/** Erkannten Text an den Entwurf hängen — kein Auto-Senden, nur ein Trennzeichen wenn nötig. */
export function withTranscript(draft: string, text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean === "") return draft;
  if (draft.trim() === "") return clean;
  return /[\s\n]$/.test(draft) ? draft + clean : `${draft} ${clean}`;
}

/**
 * Das mitlaufende Diktat: der getippte Grundtext bleibt, der gesprochene Teil wird bei jedem
 * Stand neu gesetzt. Würde jede Vorschau angehängt, stünde derselbe Satz mehrfach in der Eingabe.
 */
export function withDictation(base: string, heard: string): string {
  const spoken = heard.replace(/\s+/g, " ").trim();
  if (spoken === "") return base;
  if (base.trim() === "") return spoken;
  return /[\s\n]$/.test(base) ? base + spoken : `${base} ${spoken}`;
}

/** Kürzt einen zu langen Text an einer Zeichengrenze (Byte-Grenze des Vertrags) und sagt, ob. */
export function clipForReading(text: string): { text: string; truncated: boolean } {
  const encoder = new TextEncoder();
  if (encoder.encode(text).length <= TTS_MAX_TEXT_BYTES) return { text, truncated: false };
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (encoder.encode(text.slice(0, mid)).length <= TTS_MAX_TEXT_BYTES) lo = mid;
    else hi = mid - 1;
  }
  return { text: text.slice(0, lo), truncated: true };
}

/** Markdown zu Sprechtext: Darstellungszeichen fallen weg, der Inhalt bleibt zum Anhören. */
export function speakableText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`{3,}[^\n]*\n?/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.|>)\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2")
    .replace(/(^|[^_])_([^_]+)_/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
