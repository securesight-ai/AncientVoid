/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `desktop` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const desktopMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 21,
    name: "desktop-actions",
    // EPIC-P11 (ADR-0031): typing requests for the desktop companion; the
    // text column is cleared once an action ends.
    sql: `
      CREATE TABLE desktop_actions (
        id TEXT PRIMARY KEY,
        companion TEXT NOT NULL,
        created_at TEXT NOT NULL,
        state TEXT NOT NULL,
        text TEXT
      );
    `,
  },
];
