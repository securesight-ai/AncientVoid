/**
 * Plan Schritt 9: die Zusatzanfrage liefert eine feste Form — höchstens drei Zeilen, je Zeile eine
 * Weiterfrage. Diese Funktion ist die einzige Stelle, die Modelltext in Weiterfragen übersetzt; sie
 * ist rein, damit die Form ohne Modellprüfbar ist.
 */
const FOLGEFRAGEN_HOECHSTENS = 3;
const KURZESTE = 15;
const LAENGSTE = 140;

/** Aufzählungszeichen, Nummern und Anführungszeichen ab — was bleibt, ist der nackte Satz. */
function Zeile(breite: string): string {
  let text = breite.trim();
  // Anführungszeichen können vor der Aufzählung stehen („1. …“) — also beide Hüllen abwechselnd ab.
  for (let versuch = 0; versuch < 3; versuch += 1) {
    text = text.replace(/^["„'`]+|["“'`.]+$/g, "").trim();
    text = text.replace(/^[-*•>]\s*/, "").replace(/^\d+\s*[.)]\s*/, "").trim();
  }
  return text;
}

export function folgefragenAusText(text: string): string[] {
  const gefunden: string[] = [];
  const gesehen = new Set<string>();
  for (const roh of text.split("\n")) {
    const zeile = Zeile(roh);
    if (zeile.length < KURZESTE || zeile.length > LAENGSTE) continue;
    const schluessel = zeile.toLocaleLowerCase("de");
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    gefunden.push(zeile);
    if (gefunden.length >= FOLGEFRAGEN_HOECHSTENS) break;
  }
  return gefunden;
}


/**
 * Die Lücke, um die es hier geht: die letzte Menschenfrage und die Antwort, die darauf folgte.
 * Beides stammt aus dem gespeicherten Verlauf, damit die Zusatzanfrage rückwirkend möglich ist.
 */
export interface FrageUndAntwort {
  frage: string;
  antwort: string;
  antwortFolge: number;
}

export function letzteFrageUndAntwort(
  ereignisse: readonly { type: string; seq: number; payload: unknown }[],
): FrageUndAntwort | null {
  let antwort: { text: string; seq: number } | null = null;
  for (const e of ereignisse) {
    if (e.type !== "assistant") continue;
    const text = (e.payload as { text?: unknown })?.text;
    if (typeof text === "string" && text.trim()) antwort = { text, seq: e.seq };
  }
  if (!antwort) return null;
  let frage: string | null = null;
  for (const e of ereignisse) {
    if (e.seq >= antwort.seq || e.type !== "user") continue;
    const text = (e.payload as { text?: unknown })?.text;
    if (typeof text === "string" && text.trim()) frage = text;
  }
  return frage ? { frage, antwort: antwort.text, antwortFolge: antwort.seq } : null;
}

/**
 * Vorrang fuer Menschenzuege: die Zusatzanfrage laeuft nur, wenn die Sitzung gerade nichts arbeitet.
 * Gerastet ist alles, was nicht zu den arbeitenden Zustanden zaehlt — angehaltene, geparkte oder
 * unterbrochene Sitzungen holen sich die Weiterfragen damit ebenso nach.
 */
const ARBEITET = new Set(["working", "queued", "starting", "waiting_approval"]);

export function sitzungRuht(status: string | undefined): boolean {
  return status === undefined || !ARBEITET.has(status);
}

/**
 * Das Prüffenster für die Zusatzanfrage reicht vom Ende der Unterhaltung zurück — die letzte Antwort
 * liegt dort, nicht am Anfang. Ein von vorn begrenztes Fenster würde in einem langen Gespräch die
 * älteste Frage-Antwort-Paarung erwischen und dazu Weiterfragen anbieten.
 */
export function fensterAnsatz(letzteFolge: number, grenze: number): number {
  const bis = Number.isFinite(letzteFolge) && letzteFolge > 0 ? letzteFolge : 0;
  return Math.max(0, bis - Math.max(1, grenze));
}
