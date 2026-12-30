import type { SharedPosition } from "@ancientvoid/contracts";

/** Älter ist kein „hier“ mehr. Jede Frage bringt einen frischen Standort mit; das hier trägt lange Aufträge und Nachfragen. */
const KEEP_MS = 2 * 60 * 60_000;

/** Der letzte freigegebene Standort je Gespräch. Nur im Speicher: Ein Neustart vergisst ihn, und kein Verlauf enthält ihn. */
export class Positions {
  private readonly bySession = new Map<string, SharedPosition>();
  private readonly now: () => Date;
  constructor(now: () => Date) {
    this.now = now;
  }

  /** `null`: Der Mensch hat die Freigabe ausgeschaltet, ab jetzt gilt auch der alte Standort nicht mehr. */
  share(sessionId: string, position: SharedPosition | null): void {
    for (const [id, one] of this.bySession) if (this.ageMs(one) > KEEP_MS) this.bySession.delete(id);
    if (position) this.bySession.set(sessionId, position);
    else this.bySession.delete(sessionId);
  }

  of(sessionId: string): SharedPosition | null {
    const position = this.bySession.get(sessionId);
    return position && this.ageMs(position) <= KEEP_MS ? position : null;
  }

  ageMs(position: SharedPosition): number {
    return Math.max(0, this.now().getTime() - Date.parse(position.at));
  }
}
