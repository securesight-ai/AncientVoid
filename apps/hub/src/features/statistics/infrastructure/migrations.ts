/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `statistics` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const statisticsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 25,
    name: "turn-metrics",
    // EPIC-P21 T21.3: one row per finished turn — a cache, rebuilt from the JSONL (K7).
    sql: `
      CREATE TABLE turn_metrics (
        session_id TEXT NOT NULL,
        turn INTEGER NOT NULL,
        adapter TEXT NOT NULL,
        model TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        tokens REAL,
        tokens_source TEXT,
        cost_usd REAL,
        events INTEGER NOT NULL,
        tool_calls INTEGER NOT NULL,
        outcome TEXT NOT NULL,
        PRIMARY KEY (session_id, turn)
      );
      CREATE INDEX turn_metrics_adapter ON turn_metrics (adapter, model, ended_at);
    `,
  },
  {
    id: 36,
    name: "statistics-rollup-cache",
    // EPIC-P56 T56.2: Cache für Statistik-Fakten. Die Quellen bleiben Journal
    // (JSONL) und Team-Record (K7) — jede Zeile ist per rebuild() aus ihnen
    // rekonstruierbar; basis_last_seq/basis_updated_at steuern die Nachführung.
    sql: `
      CREATE TABLE IF NOT EXISTS session_stat_facts (
        session_id TEXT PRIMARY KEY,
        adapter TEXT NOT NULL,
        model TEXT,
        wall_ms INTEGER,
        active_ms INTEGER NOT NULL,
        turns INTEGER NOT NULL,
        open_turn INTEGER NOT NULL,
        end_reason TEXT,
        basis_last_seq INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS session_stat_facts_group ON session_stat_facts (adapter, model);
      CREATE TABLE IF NOT EXISTS gate_wait_facts (
        session_id TEXT NOT NULL,
        gate_id TEXT NOT NULL,
        tool_name TEXT,
        wait_ms INTEGER,
        status TEXT NOT NULL,
        PRIMARY KEY (session_id, gate_id)
      );
      CREATE TABLE IF NOT EXISTS tool_stat_facts (
        session_id TEXT NOT NULL,
        tool TEXT NOT NULL,
        calls INTEGER NOT NULL,
        failed INTEGER NOT NULL,
        ok INTEGER NOT NULL,
        error_status_unknown INTEGER NOT NULL,
        unanswered INTEGER NOT NULL,
        PRIMARY KEY (session_id, tool)
      );
      CREATE TABLE IF NOT EXISTS recovery_facts (
        session_id TEXT NOT NULL,
        interrupted_at TEXT NOT NULL,
        recovered_at TEXT,
        recovery_ms INTEGER,
        PRIMARY KEY (session_id, interrupted_at)
      );
      CREATE TABLE IF NOT EXISTS team_stat_facts (
        team_id TEXT PRIMARY KEY,
        tasks INTEGER NOT NULL,
        open_tasks INTEGER NOT NULL,
        unknown_tasks INTEGER NOT NULL,
        done_tasks INTEGER NOT NULL,
        failed_tasks INTEGER NOT NULL,
        tasks_with_dispatches INTEGER NOT NULL,
        retry_tasks INTEGER NOT NULL,
        dispatches INTEGER NOT NULL,
        stale_dispatches INTEGER NOT NULL,
        basis_updated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: 37,
    name: "statistics-slice-dims",
    // EPIC-P56 T56.3: Zeitraum-/Projekt-/Host-/Harness-Schnitte als
    // Cache-Dimensionen (docs/statistik-metriken.md). Die Dimensionen stammen
    // aus denselben Quellen wie die Fakten (SessionRecord bzw. Team-Record,
    // K7); Zeilen ohne Dimensionen (Stand vor dieser Migration) gelten als
    // veraltet und werden beim nächsten Rollup-Lauf neu abgeleitet — kein
    // SQL-Backfill, das Team-Records liegen außerhalb der Datenbank.
    sql: `
      ALTER TABLE session_stat_facts ADD COLUMN project TEXT NOT NULL DEFAULT '';
      ALTER TABLE session_stat_facts ADD COLUMN host_id TEXT NOT NULL DEFAULT '';
      ALTER TABLE session_stat_facts ADD COLUMN harness TEXT NOT NULL DEFAULT '';
      ALTER TABLE session_stat_facts ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
      CREATE INDEX IF NOT EXISTS session_stat_facts_dims ON session_stat_facts (project, host_id, harness, created_at);
      ALTER TABLE team_stat_facts ADD COLUMN project TEXT NOT NULL DEFAULT '';
      ALTER TABLE team_stat_facts ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    id: 46,
    name: "turn-metrics-model-source-and-bytes",
    // EPIC-P117 T117.16 (ADR-0155 §6): Modellquelle und übertragene Bytes je Zug. Der Cache bleibt
    // aus dem Journal wieder aufbaubar (K7): Zeilen von davor tragen beides nicht (NULL) und weichen
    // beim nächsten Zugende ihrer Session — kein SQL-Backfill, die Werte stehen nur im JSONL.
    sql: `
      ALTER TABLE turn_metrics ADD COLUMN model_source TEXT;
      ALTER TABLE turn_metrics ADD COLUMN bytes INTEGER;
    `,
  },
];
