/**
 * Plan Schritt 9, Fläche: die Zusatzanfrage des Hubs kommt nur ins Spiel, wenn die Antwort selbst
 * keine Weiterfragen nennt und die Sitzung ruht. Diese Entscheidung ist reine Rechnung — die Fläche
 * fragt nicht, weil ein Knopf fehlt, sondern weil die Lücke da ist.
 */
/**
 * Die echte Lücke: eine Antwort, die selbst keine Weiterfrage vorschlägt. Nicht verwechseln mit den
 * festen Knopf-Ids, die die Fläche aus der Antwort dichtet — die sind fast immer vorhanden.
 */
export function lueckeInAntwort(antwort: { suggestions: readonly string[] } | null): boolean {
  return antwort !== null && antwort.suggestions.length === 0;
}

export interface FolgefragenLuecke {
  /** Die Sitzung arbeitet nicht — Menschenzüge haben Vorrang. */
  ruht: boolean;
  /** Die Antwort nennt selbst keine Weiterfrage. */
  luecke: boolean;
  /** Für diese Antwort wurde schon gefragt — ein dritter Versuch bringt nichts. */
  bereitsGeholt: boolean;
}

export function zusatzAnfordern(entscheid: FolgefragenLuecke): boolean {
  return entscheid.ruht && entscheid.luecke && !entscheid.bereitsGeholt;
}
