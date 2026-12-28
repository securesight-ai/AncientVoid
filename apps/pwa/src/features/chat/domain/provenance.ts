/**
 * Chat-Fassade WP3 — „Warum diese Antwort?“
 *
 * Belegte Herkunft, kein ausgedachtes Denkbild: was der Hub über die Sitzung weiß, steht hier
 * — und nur das. Fehlt ein Wert (etwa weil das Adapter-Standardmodell genutzt wird), fällt die
 * Zeile weg, statt „unbekannt“ zu behaupten.
 */
export interface ProvenanceInput {
  adapter: string | null;
  /** Das Modell, das tatsächlich antwortete; `null` = Standard des Adapters. */
  model: string | null;
  /** Anzeige-Pfad des Arbeitsordners, falls bekannt. */
  project: string | null;
  sessionId: string | null;
  sessionTitle: string | null;
  /** Zeitstempel der Antwort (ISO), nicht der Blick in die Oberfläche. */
  answeredAt: string | null;
  /** Die Antwortlänge, schon als Wort der Oberfläche (roh = `kurz`). */
  style: string | null;
  sourceCount: number;
  /** Hat die Sitzung auf dem Weg eine Freigabe gebraucht? */
  neededApproval: boolean;
  /** Wie viele Fragen in dieser Sitzung schon gestellt wurden. */
  questionCount: number;
}

export interface ProvenanceFact {
  /** Schlüssel im i18n-Katalog (`chat.why_<id>`). */
  id: string;
  value: string;
}

const present = (value: string | null): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" || trimmed === "null" ? null : trimmed;
};

/** Die Herkunft als geordnete, kurze Faktenliste — leere Zeilen gibt es nicht. */
export function provenanceOf(input: ProvenanceInput): ProvenanceFact[] {
  const facts: ProvenanceFact[] = [];
  const push = (id: string, value: string | null | number, suffix = ""): void => {
    const text = typeof value === "number" ? String(value) : present(value);
    if (text === null || text === "") return;
    facts.push({ id, value: `${text}${suffix}` });
  };
  push("adapter", input.adapter);
  push("model", input.model);
  push("project", input.project);
  push("session", input.sessionTitle ?? input.sessionId);
  push("session_id", input.sessionTitle ? input.sessionId : null);
  push("answered_at", input.answeredAt);
  push("style", input.style);
  if (input.sourceCount > 0) push("sources", input.sourceCount);
  if (input.neededApproval) facts.push({ id: "approval", value: "ja" });
  push("turns", input.questionCount);
  return facts;
}
