/**
 * EPIC-P106 T106.42 — der Hafen des Features `identity` (ADR-0146).
 *
 * Die Datenbank bleibt in der Composition: das Feature deklariert nur, was es an Datenbankzugriff
 * braucht. So bleibt die **eine** Hub-Datenbank instanzident (Weg B1, T74.6/ADR-0019) und
 * `packages/core` muss kein Feature importieren.
 */
/** Ein ausgeführter Schreibsatz — nur die geänderte Zeilenzahl interessiert. */
interface PreparedRun {
  readonly changes: number | bigint;
}

/** Der prepared-Satz, den `identity` braucht (Lesen und Schreiben). */
interface IdentityStatement {
  run(...params: unknown[]): PreparedRun;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — von der Composition mit `HubDatabase` erfüllt. */
export interface IdentityDb {
  prepare(sql: string): IdentityStatement;
}
