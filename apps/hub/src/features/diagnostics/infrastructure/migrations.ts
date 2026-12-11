/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `diagnostics` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const diagnosticsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 31,
    name: "trusted-projects",
    // EPIC-P46 T46.7 (ADR-0058 §9): Freigabe für Diagnose-Prüfer, die Projektcode starten.
    sql: `
      CREATE TABLE trusted_projects (
        project TEXT PRIMARY KEY,
        trusted_by TEXT,
        trusted_at TEXT NOT NULL
      );
    `,
  },
];
