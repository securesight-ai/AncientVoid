import type { SharedPosition } from "@ancientvoid/contracts";

/** Älter ist kein „hier“ mehr. Jede Frage bringt einen frischen Standort mit; das hier trägt lange Aufträge und Nachfragen. */
const KEEP_MS = 2 * 60 * 60_000;

/** Der letzte freigegebene Standort je Gespräch. Nur im Speicher: Ein Neustart vergisst ihn, und kein Verlauf enthält ihn. */
export class Positions {
  private readonly bySession = new Map<string, { position: SharedPosition; since: number }>();
  private readonly now: () => Date;
  constructor(now: () => Date) {
    this.now = now;
  }

  /** `null`: Der Mensch hat die Freigabe ausgeschaltet, ab jetzt gilt auch der alte Standort nicht mehr. */
  share(sessionId: string, position: SharedPosition | null): void {
    for (const id of [...this.bySession.keys()]) if (!this.of(id)) this.bySession.delete(id);
    if (position) this.bySession.set(sessionId, { position, since: this.now().getTime() });
    else this.bySession.delete(sessionId);
  }

  of(sessionId: string): SharedPosition | null {
    return this.ageMs(sessionId) <= KEEP_MS ? this.bySession.get(sessionId)!.position : null;
  }

  /** Gezählt ab dem Eintreffen: Die Uhr eines Handys kann falsch gehen. */
  ageMs(sessionId: string): number {
    const shared = this.bySession.get(sessionId);
    return shared ? this.now().getTime() - shared.since : Infinity;
  }
}
