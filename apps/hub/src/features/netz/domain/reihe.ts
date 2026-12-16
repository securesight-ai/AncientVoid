/** Ein Punkt einer Reihe: Zeit in ms seit der Epoche, Wert in der Einheit der Regel (Prozent). */
export interface Punkt {
  readonly ts: number;
  readonly value: number;
}

/**
 * Seit wann die Reihe (ältester Punkt zuerst) ununterbrochen auf oder über der Schwelle liegt:
 * der Anfang des Schlusslaufs, der die Schwelle hält. Null, wenn der letzte Punkt darunter
 * liegt oder die Reihe leer ist.
 */
export function seitSchwelle(reihe: readonly Punkt[], schwelle: number): number | null {
  let seit: number | null = null;
  for (const punkt of reihe) {
    if (punkt.value >= schwelle) seit ??= punkt.ts;
    else seit = null;
  }
  return seit;
}
