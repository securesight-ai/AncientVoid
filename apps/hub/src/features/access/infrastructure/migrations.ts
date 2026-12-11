/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `access` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const accessMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 43,
    name: "access-inventory",
    // EPIC-P97 T97.4: Bestand der Zugänge auf dem Rechner — Namen, Pfade und
    // Rechte, nie Werte.
    sql: `
      CREATE TABLE access_items (
        kind TEXT NOT NULL,
        path TEXT NOT NULL,
        name TEXT NOT NULL,
        mode TEXT NOT NULL,
        warnings TEXT NOT NULL,
        first_seen TEXT NOT NULL,
        present INTEGER NOT NULL,
        PRIMARY KEY (kind, path, name)
      );
      CREATE TABLE access_scans (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        baseline_at TEXT NOT NULL,
        last_run_at TEXT NOT NULL,
        complete INTEGER NOT NULL,
        unreadable INTEGER NOT NULL
      );
    `,
  },
];
