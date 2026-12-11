/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `media` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const mediaMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 20,
    name: "media-jobs",
    // EPIC-P10.5 (ADR-0030): video analysis jobs; files live in data/media/<id>/.
    sql: `
      CREATE TABLE media_jobs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        state TEXT NOT NULL
      );
    `,
  },
];
