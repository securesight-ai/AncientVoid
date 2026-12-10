/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `fleet` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const fleetMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 11,
    name: "fleet",
    sql: `
      CREATE TABLE fleet_invites (
        code_hash TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        used_by TEXT
      );
      CREATE TABLE fleet_peers (
        host_id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        token TEXT NOT NULL,
        protocol_version INTEGER NOT NULL,
        paired_at TEXT NOT NULL
      );
    `,
  },
];
