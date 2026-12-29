/**
 * Das Fenster, dessen Werkzeugschritte zu einer Antwort gehören (Plan Punkt 3): alles nach der
 * Frage bis zur Antwort selbst. Die Hub-Route wertet genau diese Folgen aus — nicht den ganzen Chat,
 * denn die bisherige Auswertung über den ganzen Verlauf stellte Quellen zur letzten Antwort bereit,
 * die dort nie vorkamen.
 */
export interface LaufenderEintrag {
  kind: string;
  seq: number;
}

export function quellenFenster(eintraege: readonly LaufenderEintrag[]): { von: number; bis: number } {
  const frage = [...eintraege].reverse().find((e) => e.kind === "question")?.seq ?? 0;
  const antwort = [...eintraege].reverse().find((e) => e.kind === "answer")?.seq ?? 0;
  return { von: frage, bis: antwort };
}
