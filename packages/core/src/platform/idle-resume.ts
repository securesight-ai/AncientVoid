import type { Adapter } from "@ancientvoid/contracts";

/**
 * ADR-0129/0133 (K7): ein Adapter ohne persistenten Prozess, dessen Lauf auch
 * zwischen zwei Zügen weiterarbeitet (Loop wartet auf Review oder CI). Sagt er
 * für eine Session ja, ruft die Recovery `recover()` trotz `idle`, und ein
 * geordnetes Herunterfahren trennt nur, statt die Session zu stoppen.
 * Core-intern — kein Teil des Adapter-Vertrags.
 */
export type ResumableAdapter = Adapter & {
  resumesWhileIdle?(sessionId: string): Promise<boolean>;
  /** Wartet, bis der Wiederaufnahme-Stand geschrieben ist (nach dem Abbruch-Signal). */
  detach?(sessionId: string): Promise<void>;
  /** ADR-0133: Beim Übergeben endet dieser Lauf (nur parken ließe ihn weiterlaufen). */
  endsOnHandover?(sessionId: string): Promise<boolean>;
};
