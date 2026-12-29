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
  "Setze ganz ans Ende deiner Antwort genau eine Zeile mit drei kurzen Vorschlägen: Folgefragen: Vorschlag 1 | Vorschlag 2 | Vorschlag 3 (auch erlaubt: dieselbe Zeile mit >> am Anfang, oder die drei Vorschläge als Aufzählung unter einer kurzen Überschrift). Formuliere jeden Vorschlag so, wie der Mensch ihn selbst schreiben würde — ein Auftrag oder eine Frage, die aus deinem Gesagten folgt, nie ein allgemeines Angebot wie \"Was steht heute an?\" oder \"Kann ich dir helfen?\", und nie eine Frage, die du in der Antwort schon selbst gestellt hast. Lass die Zeile ganz weg, wenn deine Antwort keinen Inhalt hatte oder wirklich nichts passt.",
] as const;

/**
 * Der Block für den Prompt; leer wäre ein Fehler im Aufrufer, deshalb immer vollständig. Die To-do-Liste steht bei jeder
 * Frage dabei: Nur mit der ersten Nachricht zugestellt, ging sie nach einer Begrüßung unter (sim/P0049 V4). `call` ist der
 * fertige Befehl zum Melden, `only` sagt, dass das Harness kein eigenes Werkzeug hat. `review` ist der Pfad der
 * Review-Anleitung (ADR-0190); das Angebot ist im Chat der erste Vorschlag und steht deshalb direkt hinter deren Zeile.
 */
export function chatFaceText(plan: { call?: string | undefined; only?: boolean; review?: string | undefined } = {}): string {
  const how = plan.call && plan.only ? `über die Shell: ${plan.call}` : `in deinem Aufgaben-Werkzeug${plan.call ? `, ohne ein solches ${plan.call}` : ""}`;
  const todo = `Soll der Mensch etwas mit zwei oder mehr Schritten oder Teilen bekommen, ist dein allererster Schritt die To-do-Liste, ${how}. Genau ein Punkt läuft; hake ihn sofort ab, bevor du den nächsten beginnst. Der Mensch sieht die Liste neben dem Gespräch: Benenne die Punkte in Alltagssprache.`;
  const review = plan.review
    ? [`Hast du für diese Antwort Programmcode geändert und geprüft, steht direkt hinter „Folgefragen:“ als Vorschlag 1 „Prüf die Änderung noch einmal kritisch“, in der Sprache des Menschen; sonst kommt er nicht vor. Schickt der Mensch ihn oder verlangt er selbst eine Gegenprüfung, lies zuerst \`${plan.review}\`, folge der Anleitung und berichte in gewöhnlichen Worten.`]
    : [];
  return [CHAT_FACE_HEAD, ...[todo, ...CHAT_FACE_LINES, ...review].map((line) => `- ${line}`)].join("\n");
}
