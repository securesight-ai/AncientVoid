/**
 * Plan Schritt 9, Fläche: die Zusatzanfrage des Hubs kommt nur ins Spiel, wenn die Antwort selbst
 * keine Weiterfragen nennt und die Sitzung ruht. Diese Entscheidung ist reine Rechnung — die Fläche
 * fragt nicht, weil ein Knopf fehlt, sondern weil die Lücke da ist.
 */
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
