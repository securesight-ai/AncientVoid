/**
 * Die Migration der `chat`-Tabelle: gemessene Verdichtungsläufe.
 *
 * Die Id bleibt global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen — deshalb am Ende.
 */
export const chatMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 54,
    name: "compaction_runs",
    sql: `
      CREATE TABLE IF NOT EXISTS compaction_runs (
        session_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        harness TEXT NOT NULL,
        adapter TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL,
        seconds REAL NOT NULL,
        ok INTEGER NOT NULL,
        recorded_at TEXT NOT NULL,
        UNIQUE (session_id, started_at)
      );
      CREATE INDEX IF NOT EXISTS idx_compaction_runs_pair
        ON compaction_runs (harness, model, started_at DESC);
    `,
  },
  {
    id: 55,
    name: "compaction_runs_glaubwuerdig",
    // Nachfüllen vor der Paarungsregel hat verwaiste Beginne mit späten Enden zu Stunden
    // gepaart (gemessen: ein „Lauf" von 4,4 Stunden). Solche Zeilen ziehen die Mitte nach oben
    // und machen die Anzeige falsch; gemessen erfolgreich war nichts über 67 Minuten.
    sql: `
      DELETE FROM compaction_runs WHERE seconds > 7200;
    `,
  },
];
