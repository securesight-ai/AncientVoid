/**
 * EPIC-P106 T106.46: die Häfen der approvals-Fläche. Die Fläche sieht keine Kern-Klasse
 * (Regel 3): die SQLite-Verbindung kommt als Griff der Composition (Weg B1, ADR-0146).
 */
interface ApprovalsStatement {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface ApprovalsDb {
  prepare(sql: string): ApprovalsStatement;
}
