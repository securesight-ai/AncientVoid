/** EPIC-P101 T101.18: Uhr für die Domain — kein `Date.now()`/`new Date()` in Regeln. */
export interface Clock {
  nowMs(): number;
  nowIso(): string;
}

/** ID-Quelle für die Domain — kein `node:crypto` in Regeln. */
export interface IdFactory {
  newId(): string;
}
