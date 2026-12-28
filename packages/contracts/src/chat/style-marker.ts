/**
 * Chat-Fassade: der Stil-Hinweis am Promptende.
 *
 * Er gelangt nur in den Prompt, den der Adapter liest. Jede Anzeige entfernt ihn am Ende
 * wieder, auch die klassische Sitzungskarte und der Titeldialog. Text in der Mitte bleibt
 * unberührt, damit zitierte Zeilen nicht verändert werden. Ältere reine Marker werden weiter
 * entfernt, damit alte Verläufe sauber bleiben.
 */
const STYLE_MARKER_HEAD = "[[av-chat-stil:";
const STYLE_MARKER_TAIL = "]]";
const STYLE_NAMES = ["kurz", "standard", "ausfuehrlich"] as const;

const STYLE_INSTRUCTION: Record<(typeof STYLE_NAMES)[number], string> = {
  kurz: "Bitte halte die Antwort kurz: maximal drei Sätze, ohne Vorrede.",
  standard: "Bitte antworte in normaler Chatlänge: direkt, aber vollständig genug für die Frage.",
  ausfuehrlich: "Bitte antworte ausführlich und strukturiert: Ergebnis, Begründung und konkrete Schritte.",
};

export function chatStyleMarker(style: (typeof STYLE_NAMES)[number]): string {
  return `${STYLE_INSTRUCTION[style]}\n${STYLE_MARKER_HEAD}${style}${STYLE_MARKER_TAIL}`;
}

/** Anzeigeform: nur der ganze Stil-Hinweis am Ende wird entfernt, alles andere bleibt Text. */
export function stripChatStyleMarker(text: string): string {
  const trimmed = text.trimEnd();
  for (const style of STYLE_NAMES) {
    const marker = `${STYLE_MARKER_HEAD}${style}${STYLE_MARKER_TAIL}`;
    const suffix = `

${STYLE_INSTRUCTION[style]}
${marker}`;
    if (trimmed.endsWith(suffix)) return trimmed.slice(0, -suffix.length).trim();
    const legacy = `

${marker}`;
    if (trimmed.endsWith(legacy)) return trimmed.slice(0, -legacy.length).trim();
    if (trimmed.endsWith(marker)) return trimmed.slice(0, -marker.length).trim();
  }
  return trimmed.trim();
}
