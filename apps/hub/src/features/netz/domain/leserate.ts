/**
 * EPIC-P110 T110.21/T110.22 (AC-P110-9): Read Disturb. Häufig gelesene Dateien lesen auf TLC-SSDs mit der Zeit
 * langsamer, bis sie neu geschrieben werden. Gemessen wird das Symptom selbst, nicht die Zahl der Lesevorgänge
 * (`atime` zählt sie nicht): die Lesegeschwindigkeit je großer Datei.
 */

export const NETZ_LESE = {
  /** Langsam ist, was mehr als 30 % unter dem Vergleichswert liegt. */
  anteil: 0.7,
  /** So viele langsame Messungen hintereinander: eine allein kann eine beschäftigte Platte sein. */
  messungen: 2,
  /** Abstand zweier Messungen einer Datei. */
  taktMs: 86_400_000,
  /** Ohne Messung in dieser Spanne gilt nichts mehr — die Datei ist weg oder niemand misst. */
  gueltigMs: 3 * 86_400_000,
  /** So lange bleibt eine Messung als Vergleich stehen. */
  verlaufMs: 90 * 86_400_000,
} as const;

export interface LeseMessung {
  readonly pfad: string;
  /** Zeitpunkt der Messung in ms. */
  readonly ts: number;
  readonly mtimeMs: number | null;
  readonly bytes: number | null;
  readonly mount: string | null;
  readonly bytesProSek: number;
}

export interface LeseBefund {
  readonly pfad: string;
  /** Erste Messung des ununterbrochen langsamen Laufs. */
  readonly seitMs: number;
}

/**
 * Vergleichswert einer Datei ist der höhere aus zwei Werten: ihre beste eigene Messung seit dem letzten
 * Schreiben (neu geschrieben = neue `mtime` = neuer Verlauf) und die schnellste andere große Datei auf
 * demselben Einhängepunkt. Der zweite findet auch eine Datei, die schon vor der ersten Messung langsam war.
 */
export function leseBefunde(messungen: readonly LeseMessung[], jetztMs: number): LeseBefund[] {
  const jeDatei = new Map<string, LeseMessung[]>();
  for (const m of [...messungen].sort((a, b) => a.ts - b.ts)) {
    const reihe = jeDatei.get(m.pfad);
    if (reihe) reihe.push(m);
    else jeDatei.set(m.pfad, [m]);
  }
  const aktuelle = [...jeDatei.values()].map((reihe) => reihe.at(-1)!).filter((m) => jetztMs - m.ts <= NETZ_LESE.gueltigMs);
  return aktuelle.flatMap((letzte) => {
    const stand = jeDatei.get(letzte.pfad)!.filter((m) => m.mtimeMs === letzte.mtimeMs && m.bytes === letzte.bytes);
    const nachbarn = aktuelle.filter((m) => m.pfad !== letzte.pfad && m.mount !== null && m.mount === letzte.mount);
    const vergleich = Math.max(...stand.map((m) => m.bytesProSek), ...nachbarn.map((m) => m.bytesProSek));
    const langsamAb = stand.findLastIndex((m) => m.bytesProSek >= vergleich * NETZ_LESE.anteil) + 1;
    const lauf = stand.slice(langsamAb);
    return lauf.length < NETZ_LESE.messungen ? [] : [{ pfad: letzte.pfad, seitMs: lauf[0]!.ts }];
  });
}
