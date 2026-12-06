/**
 * EPIC-P106 T106.45 (Weg B1, ADR-0146): das Desktop-Feature besitzt **keine** Datenbank — die
 * Composition reicht den Griff weiter, und das Feature sieht nur die Zeilenzugriffe, die es tat-
 * sächlich tut. Kein Import aus `@ancientvoid/core` in einem Feature (P106 §3.5, G4).
 */
export interface DesktopStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface DesktopDb {
  prepare(sql: string): DesktopStatement;
}
