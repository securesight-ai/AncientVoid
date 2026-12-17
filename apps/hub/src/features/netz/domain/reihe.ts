/** Ein Punkt einer Reihe: Zeit in ms seit der Epoche, Wert in der Einheit der Regel (Prozent). */
export interface Punkt {
  readonly ts: number;
  readonly value: number;
}

/**
 * Seit wann der Zustand ununterbrochen auf oder über der Schwelle liegt, gerechnet vom laufenden
 * Messwert `ist` rückwärts durch die Fenster (jüngstes zuerst, Punkte je ältester bis neuester).
 * Ein Fenster wird erst gelesen, wenn das jüngere ganz über der Schwelle liegt; der erste Punkt
 * unter der Schwelle beendet die Arbeit. Reichen alle Fenster nicht, gilt der älteste Punkt.
 */
export function seitSchwelle(ist: Punkt, fenster: Iterable<readonly Punkt[]>, schwelle: number): number {
  let seit = ist.ts;
  for (const reihe of fenster) {
    const unter = reihe.findLastIndex((punkt) => punkt.value < schwelle);
    // Liegt auch der neueste Punkt unter der Schwelle, beginnt der Lauf erst nach diesem Fenster.
    if (unter === reihe.length - 1) return seit;
    // Der Punkt nach dem letzten unter der Schwelle beginnt den Lauf; liegt das Fenster ganz darüber, zählt der älteste.
    seit = reihe[unter + 1]?.ts ?? reihe[0]?.ts ?? seit;
    if (unter !== -1) return seit;
  }
  return seit;
}
