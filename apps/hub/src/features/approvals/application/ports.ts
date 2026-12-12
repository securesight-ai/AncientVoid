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

/** EPIC-P112 T112.18: Datei-I/O für MCP-Bridge-Configs (presentation ohne fs). */
export interface SecureFiles {
  exists(path: string): Promise<boolean>;
  mkdir(path: string, mode: number): Promise<void>;
  writeFile(path: string, content: string, mode: number): Promise<void>;
  chmod(path: string, mode: number): Promise<void>;
}
