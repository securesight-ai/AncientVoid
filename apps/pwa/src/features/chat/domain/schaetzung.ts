import type { VerdichtungsMitte } from "@ancientvoid/contracts";

/**
 * Die Schätzung für eine laufende Zusammenfassung.
 *
 * Genannt wird nur, was gemessen ist: die Mitte der letzten Läufe desselben Adapters und
 * Modells, Ersatz dasselbe Modell in einem anderen Adapter. Ohne Grundlage bleibt es bei der
 * tatsächlich vergangenen Zeit — eine erfundene Zahl wäre schlimmer als keine (N2).
 */
/** Unter drei Läufen ist die Mitte eines, zwei, drei: keine Grundlage, ein Zufall. */
const MIN_LAEUFE = 3;

/** Was die Fläche über eine laufende Zusammenfassung weiß. */
export interface Zusammenfassung {
  /** Seit wann sie läuft (Zeitstempel des Beginns). */
  seit: string;
  /** Die gemessenen Läufe des Hub. */
  grundlagen: readonly VerdichtungsMitte[];
  adapter: string;
  model: string;
}

type SchaetzSchluessel = "chat.status_still_seconds" | "chat.status_still_minutes" | "chat.status_over";

export interface Schaetzung {
  key: SchaetzSchluessel;
  /** `null` bei „dauert länger als üblich" — da gehört keine Zahl hin. */
  n: number | null;
}

/** Die Grundlage: derselbe Adapter und dasselbe Modell, sonst dasselbe Modell woanders. */
export function grundlage(grundlagen: readonly VerdichtungsMitte[], adapter: string, model: string): number | null {
  if (model === "" || adapter === "") return null;
  const direkt = grundlagen.find((g) => g.adapter === adapter && g.model === model && g.laufen >= MIN_LAEUFE);
  if (direkt) return direkt.medianSeconds;
  // Anderer Adapter, dasselbe Modell: der mit den meisten Läufen trägt am meisten Beleg.
  const andere = grundlagen
    .filter((g) => g.model === model && g.adapter !== adapter && g.laufen >= MIN_LAEUFE)
    .sort((a, b) => b.laufen - a.laufen || a.medianSeconds - b.medianSeconds);
  return andere[0]?.medianSeconds ?? null;
}

/** Was neben der vergangenen Zeit steht — oder nichts, wenn nichts gemessen ist. */
export function schaetzung(basis: number | null, vergangeneSekunden: number): Schaetzung | null {
  if (basis === null || basis <= 0) return null;
  const rest = basis - vergangeneSekunden;
  if (rest <= 0) return { key: "chat.status_over", n: null };
  if (rest < 90) return { key: "chat.status_still_seconds", n: Math.max(10, Math.round(rest / 10) * 10) };
  return { key: "chat.status_still_minutes", n: Math.max(1, Math.round(rest / 60)) };
}
