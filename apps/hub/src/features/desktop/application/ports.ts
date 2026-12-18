/**
 * EPIC-P106 T106.45 (Weg B1, ADR-0146): das Desktop-Feature besitzt **keine** Datenbank — die
 * Composition reicht den Griff weiter, und das Feature sieht nur die Zeilenzugriffe, die es tat-
 * sächlich tut. Kein Import aus `@ancientvoid/core` in einem Feature (P106 §3.5, G4).
 * EPIC-P112 T112.43a: node:crypto hinter DesktopIo (infrastructure).
 */
interface DesktopStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface DesktopDb {
  prepare(sql: string): DesktopStatement;
}

/**
 * Hafen für Zufall/Hash — application kennt nur diesen Griff;
 * infrastructure bindet node:crypto.
 */
export interface DesktopIo {
  randomUUID(): string;
  sha256Hex(data: string | Uint8Array): string;
  /** Hex of `byteCount` cryptographically random bytes (action ids: `d_${…}`). */
  randomHex(byteCount: number): string;
}

/** Fachlicher Speicher der Desktop-Aufträge: Zustand als JSON, Klartext getrennt und nur bis zur Abholung. */
export interface DesktopActionRepository {
  insert(id: string, companion: string, createdAt: string, state: string, text: string | null): void;
  /** Aufträge eines Companions in Anlegereihenfolge. */
  forCompanion(companion: string): { state: string; text: string | null }[];
  state(id: string): string | undefined;
  recentStates(limit: number): string[];
  allStates(): string[];
  saveState(id: string, state: string): void;
  /** Der Klartext wird nur gebraucht, bis der Companion ihn hat. */
  clearText(id: string): void;
}
