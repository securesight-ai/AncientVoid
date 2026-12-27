/**
 * Chat-Fassade: der Stil-Marker am Promptende.
 *
 * Er gelangt nur in den Prompt, den der Adapter liest. Jede Anzeige entfernt ihn am Ende
 * wieder, auch die klassische Sitzungskarte und der Titeldialog. Text in der Mitte bleibt
 * unberührt, damit zitierte Zeilen nicht verändert werden.
 */
const STYLE_MARKER_HEAD = "[[av-chat-stil:";
const STYLE_MARKER_TAIL = "]]";
const STYLE_NAMES = ["kurz", "standard", "ausfuehrlich"] as const;

export function chatStyleMarker(style: (typeof STYLE_NAMES)[number]): string {
  return `${STYLE_MARKER_HEAD}${style}${STYLE_MARKER_TAIL}`;
}

/** Anzeigeform: nur ein Marker am Ende wird entfernt, alles andere bleibt Text. */
export function stripChatStyleMarker(text: string): string {
  const trimmed = text.trimEnd();
  for (const style of STYLE_NAMES) {
    const marker = chatStyleMarker(style);
    if (trimmed.endsWith(marker)) return trimmed.slice(0, -marker.length).trim();
  }
  return trimmed.trim();
}
