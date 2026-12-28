/**
 * BUG-0503: cliamp stellt die Lautstärke in dB ein — von `volume_min` (Standard −50) bis +6 —
 * nicht in Prozent. Der Regler der Player-Seite zeigt Prozent in diesem Bereich: 0 ist die
 * Untergrenze, 100 ist +6 dB. Hat der Spieler eine andere Untergrenze eingestellt, begrenzt er
 * selbst; der Regler landet dann neben der gewählten Stelle, nie außerhalb seines Bereichs.
 */
/** Der Bereich des Spielers in dB: `volume_min` (Standard −50) bis +6. */
const DB_MIN = -50;
const DB_MAX = 6;

/** Reglerstellung in Prozent → dB für den Befehl `volume`, auf ein Zehntel dB. */
export function prozentZuDb(prozent: number): number {
  const imBereich = Math.min(100, Math.max(0, prozent));
  return Math.round((DB_MIN + (imBereich / 100) * (DB_MAX - DB_MIN)) * 10) / 10;
}

/** Die eingestellte Lautstärke in dB → Reglerstellung; `null`, meldet der Spieler keine Zahl. */
export function dbZuProzent(db: unknown): number | null {
  if (typeof db !== "number" || !Number.isFinite(db)) return null;
  const imBereich = Math.min(DB_MAX, Math.max(DB_MIN, db));
  return Math.round(((imBereich - DB_MIN) / (DB_MAX - DB_MIN)) * 100);
}
