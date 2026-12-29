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
  /** Was der Zug nachweislich getan hat (Suchen, Lesen, Ausführen) — nur Belegtes wird gezeigt. */
  work?: { searched: boolean; read: boolean; ran: boolean };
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
/**
 * Die Erklärung unter einer Antwort, in drei Teilen:
 * `summary` — was in Alltagssprache getan wurde; `facts` — die paar Zeilen, die etwas nutzen;
 * `technical` — Adapter, Ordner, Kennung: richtig fürs Nachsehen, aber nicht im Weg.
 */
export interface Provenance {
  summary: string[];
  facts: ProvenanceFact[];
  technical: ProvenanceFact[];
}

export const NO_PROVENANCE: Provenance = { summary: [], facts: [], technical: [] };

export function provenanceOf(input: ProvenanceInput): Provenance {
  const summary: string[] = [];
  const facts: ProvenanceFact[] = [];
  const technical: ProvenanceFact[] = [];
  const push = (into: ProvenanceFact[], id: string, value: string | null | number, suffix = ""): void => {
    const text = typeof value === "number" ? String(value) : present(value);
    if (text === null || text === "") return;
    into.push({ id, value: `${text}${suffix}` });
  };
  const work = input.work;
  if (work?.searched) summary.push("did_search");
  if (work?.read) summary.push("did_read");
  if (work?.ran) summary.push("did_run");
  push(facts, "answered_at", input.answeredAt);
  push(facts, "style", input.style);
  if (input.sourceCount > 0) push(facts, "sources", input.sourceCount);
  if (input.neededApproval) facts.push({ id: "approval", value: "ja" });
  push(technical, "adapter", input.adapter);
  push(technical, "model", input.model);
  push(technical, "project", input.project);
  push(technical, "session", input.sessionTitle ?? input.sessionId);
  push(technical, "session_id", input.sessionTitle ? input.sessionId : null);
  push(technical, "turns", input.questionCount);
  return { summary, facts, technical };
}
