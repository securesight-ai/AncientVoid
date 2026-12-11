/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `attachments` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const attachmentsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 14,
    name: "attachments",
    // T7.10 (ADR-0022): uploaded files by content hash; bytes and extracted
    // text live on disk next to them.
    sql: `
      CREATE TABLE attachments (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL,
        extraction TEXT NOT NULL
      );
    `,
  },
  {
    id: 42,
    name: "attachments-origin",
    // EPIC-P92 (ADR-0130): Herkunft eines Anhangs — Nutzer-Upload oder gesichertes
    // Ergebnis einer Session (dann mit Session und Pfad im Arbeitsordner).
    sql: `
      ALTER TABLE attachments ADD COLUMN origin TEXT;
      ALTER TABLE attachments ADD COLUMN session_id TEXT;
      ALTER TABLE attachments ADD COLUMN source_path TEXT;
    `,
  },
];
