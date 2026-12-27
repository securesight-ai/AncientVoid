import type { ChatStyle } from "./start.ts";

/**
 * Chat-Fassade WP3 — der Stil-Marker am Ende eines Prompts.
 *
 * Er ist nur für den Adapter gedacht: die Chat-Oberfläche soll kürzere oder längere
 * Antworten liefern, ohne Modell, Adapter oder Hub-Einstellung anzufassen. Deshalb steht
 * die gewünschte Länge als eine Zeile am Promptende, und jede Anzeige entfernt sie wieder
 * (`stripStyleMarker`). In der Zwischenablage, im Transcript und im Verlauf taucht sie
 * nie auf.
 */
const STYLE_MARKER_HEAD = "[[av-chat-stil:";
const STYLE_MARKER_TAIL = "]]";

/** Der Prompt, so wie er den Adapter erreicht. */
export function withStyleMarker(text: string, style: ChatStyle): string {
  const body = text.trimEnd();
  if (body === "") return body;
  return `${body}\n\n${STYLE_MARKER_HEAD}${style}${STYLE_MARKER_TAIL}`;
}

/**
 * Anzeigeform desselben Textes. Ein Marker wird nur am Ende entfernt — mitten im Text ist
 * er normaler Inhalt (etwa wenn jemand genau diese Zeile zitiert).
 */
export function stripStyleMarker(text: string): string {
  const trimmed = text.trimEnd();
  for (const style of ["kurz", "standard", "ausfuehrlich"] as const) {
    const marker = `${STYLE_MARKER_HEAD}${style}${STYLE_MARKER_TAIL}`;
    if (trimmed.endsWith(marker)) return trimmed.slice(0, -marker.length).trim();
  }
  return trimmed.trim();
}
