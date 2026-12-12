/**
 * EPIC-P112 T112.39: Hafen für Spiegel-Lesen (fs/sqlite) —
 * application kennt nur diesen Griff; infrastructure bindet node:*.
 */

export interface DiscoverySqliteDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
  close(): void;
}

export interface DiscoveryIo {
  pathExists(path: string): boolean;
  /** `null`, wenn die Datei fehlt oder nicht read-only zu öffnen ist. */
  openReadonlySqlite(dbPath: string): DiscoverySqliteDb | null;
}
