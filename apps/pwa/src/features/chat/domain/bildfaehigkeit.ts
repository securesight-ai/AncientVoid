import type { BildFaehigkeit } from "@ancientvoid/contracts";

/**
 * Bildfähigkeit im Eingabefeld (Schritt 7). Die Engine meldet sie je Modell; die Fläche bietet ein
 * Bild nur an, wenn die Engine das Modell **nicht** ausdrücklich blind meldet. Ungewisse Meldung =
 * anbieten, denn Raten ist keine Fähigkeit.
 */
export function bildAnerlaubt(meldung: BildFaehigkeit): boolean {
  return meldung !== "nein";
}

/**
 * Soll das Eingabefeld den Blind-Hinweis zeigen? Nur bei gemeldeter Blindheit **und** bekanntem
 * Modell — ohne Modellname fehlt die Grundlage. Der Text selbst steht als fester Schlüssel im
 * Übersetzungskatalog, damit er übersetzbar bleibt.
 */
export function blindenHinweisZeigen(meldung: BildFaehigkeit, modell: string | null): boolean {
  return meldung === "nein" && modell !== null;
}
