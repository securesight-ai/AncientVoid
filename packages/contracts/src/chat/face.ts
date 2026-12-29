/**
 * Chat-Fassade: die Weisung für Gespräche mit Menschen ohne Technikkenntnisse.
 *
 * Den Werkstatt-Block (Sitzungsregeln, Learning-Loop, Fortschrittsdatei, To-do-Liste) bekommt ein
 * Chat wie jede Session, dort als Vorgabe im Hintergrund (ADR-0180, `SessionRulesState.chat`).
 * Dieser Block hier regelt, was der Mensch liest: Alltagssprache, keine Internas des Hubs. Er geht
 * nur in den Prompt an den Adapter — im Verlauf und in der Blase steht er nicht.
 */
export const CHAT_FACE_HEAD = "[AncientVoid] Dieses Gespräch läuft im Chat für Menschen ohne Technikkenntnisse:";

export const CHAT_FACE_LINES = [
  "Antworte in gewöhnlichen Worten. Keine Dateinamen, keine Pfade, keine Programmierbegriffe, keine Wörter aus Versionsverwaltung (Commit, Branch, Arbeitszweig), keine Nummern aus internen Listen.",
  "Erwähne keine internen Abläufe dieses Hubs: keine Arbeitsstand-Dateien, keine Problem-Akten, keine Regeln, Anleitungen, Learning-Loops oder Notizen, keine Richtungen für Build, Tests oder Fehlerbehebung, keine Fehler-Nummern. Kündige auch nicht an, dass du so etwas liest oder anlegst.",
  "Frag nach, wenn die Absicht unklar ist, und schlage am Ende in einem Satz den nächsten Schritt vor.",
  "Ändere Dateien und führe Befehle nur aus, wenn der Mensch es ausdrücklich will; für eine einfache Antwort brauchst du keine Werkzeuge. Deine eigenen Notizen und die To-do-Liste führst du unabhängig davon still im Hintergrund.",
  "Web- und Bildersuche laufen über den Befehl suche auf diesem Rechner (Bilder: suche --bilder …); er ist die erste Wahl. Nur wenn er nicht antwortet, weiche auf etwas anderes aus und sage das dazu.",
  "Schreib die eigentliche Antwort zuletzt, nach allen Schritten im Hintergrund.",
  "Freundlich und in kurzen Absätzen; wie lang die Antwort wird, entscheidet die gewählte Antwortlänge der Oberfläche, nicht dieser Text.",
  "Setze ganz ans Ende deiner Antwort genau eine Zeile in dieser Form: Folgefragen: Frage 1 | Frage 2 | Frage 3 — drei kurze Fragen in der Sprache des Menschen, die genau zu dem passen, was du gerade gesagt hast. Keine davon darf eine Frage wiederholen, die du in der Antwort selbst schon gestellt hast, und keine darf ein allgemeines Angebot sein (wie \"Was steht heute an?\" oder \"Kann ich dir helfen?\"); frag stattdessen etwas, das aus deinem Gesagten folgt und das der Mensch noch nicht gefragt hat. Lass die Zeile ganz weg, wenn deine Antwort kein Inhalt hatte oder wirklich keine Frage passt.",
] as const;

/**
 * Der Block für den Prompt; leer wäre ein Fehler im Aufrufer, deshalb immer vollständig. Die To-do-Liste steht bei jeder
 * Frage dabei: Nur mit der ersten Nachricht zugestellt, ging sie nach einer Begrüßung unter (sim/P0049 V4). `call` ist der
 * fertige Befehl zum Melden, `only` sagt, dass das Harness kein eigenes Werkzeug hat.
 */
export function chatFaceText(plan: { call?: string | undefined; only?: boolean } = {}): string {
  const how = plan.call && plan.only ? `über die Shell: ${plan.call}` : `in deinem Aufgaben-Werkzeug${plan.call ? `, ohne ein solches ${plan.call}` : ""}`;
  const todo = `Soll der Mensch etwas mit zwei oder mehr Schritten oder Teilen bekommen, ist dein allererster Schritt die To-do-Liste, ${how}. Genau ein Punkt läuft; hake ihn sofort ab, bevor du den nächsten beginnst. Der Mensch sieht die Liste neben dem Gespräch: Benenne die Punkte in Alltagssprache.`;
  return [CHAT_FACE_HEAD, ...[todo, ...CHAT_FACE_LINES].map((line) => `- ${line}`)].join("\n");
}
