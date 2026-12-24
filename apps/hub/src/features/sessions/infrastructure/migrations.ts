/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `sessions` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const sessionsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 1,
    name: "initial-schema",
    sql: `
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        adapter TEXT NOT NULL,
        project TEXT NOT NULL,
        worktree_sha TEXT,
        model TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        budget_usd REAL,
        adapter_version TEXT NOT NULL,
        last_seq INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
      CREATE INDEX IF NOT EXISTS idx_sessions_adapter ON sessions(adapter);

      CREATE TABLE IF NOT EXISTS device_tokens (
        token_hash TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_used_at TEXT
      );

      CREATE TABLE IF NOT EXISTS config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
  {
    id: 2,
    name: "sessions-cost-and-activity",
    sql: `
      ALTER TABLE sessions ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
      UPDATE sessions SET updated_at = created_at WHERE updated_at = '';
      CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at);
    `,
  },
  {
    id: 3,
    name: "sessions-tokens-est",
    sql: `
      ALTER TABLE sessions ADD COLUMN tokens_est INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 6,
    name: "session-park-reason",
    sql: `
      ALTER TABLE sessions ADD COLUMN park_reason TEXT;
    `,
  },
  {
    id: 7,
    name: "session-identity",
    sql: `
      ALTER TABLE sessions ADD COLUMN control_mode TEXT NOT NULL DEFAULT 'managed';
      ALTER TABLE sessions ADD COLUMN harness TEXT NOT NULL DEFAULT 'cli';
      ALTER TABLE sessions ADD COLUMN host_id TEXT NOT NULL DEFAULT 'local';
      ALTER TABLE sessions ADD COLUMN native_session_id TEXT;
      ALTER TABLE sessions ADD COLUMN resume_version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE sessions ADD COLUMN log_offset INTEGER;
      ALTER TABLE sessions ADD COLUMN parent_session_id TEXT;
      ALTER TABLE sessions ADD COLUMN observed_at TEXT;
      ALTER TABLE sessions ADD COLUMN fork INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN input_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN writer_client TEXT;
      ALTER TABLE sessions ADD COLUMN writer_lease_until TEXT;
      CREATE TABLE IF NOT EXISTS session_inputs (
        session_id TEXT NOT NULL,
        input_id TEXT NOT NULL,
        applied_at TEXT NOT NULL,
        PRIMARY KEY (session_id, input_id)
      );
    `,
  },
  {
    id: 8,
    name: "session-archived",
    sql: `ALTER TABLE sessions ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    id: 10,
    name: "session-title",
    sql: `ALTER TABLE sessions ADD COLUMN title TEXT;`,
  },
  {
    id: 15,
    name: "metric-counters",
    // T7.7 (ADR-0023): per-turn evidence for tokens/cost. Older sessions
    // with a sum > 0 cannot prove every turn reported it: "partial".
    sql: `
      ALTER TABLE sessions ADD COLUMN metric_counters TEXT NOT NULL DEFAULT '{}';
      UPDATE sessions SET metric_counters = json_object(
        'turns', 1,
        'costEvents', CASE WHEN cost_usd > 0 THEN 1 ELSE 0 END,
        'tokenEvents', CASE WHEN tokens_est > 0 THEN 1 ELSE 0 END
      ) WHERE cost_usd > 0 OR tokens_est > 0;
    `,
  },
  {
    id: 17,
    name: "session-overview-meta",
    // T8.1/T8.6: last understandable action for the card, and pins.
    sql: `
      ALTER TABLE sessions ADD COLUMN last_activity TEXT;
      ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 18,
    name: "drafts",
    // T8.4 (ADR-0025): one shared, revisioned draft per session.
    sql: `
      CREATE TABLE drafts (
        session_id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        attachment_ids TEXT NOT NULL,
        revision INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        device TEXT
      );
    `,
  },
  {
    id: 22,
    name: "session-permission-mode",
    // EPIC-P15 (ADR-0033): the permission mode a session runs in (null: the
    // adapter has none). The model already has its column.
    sql: `
      ALTER TABLE sessions ADD COLUMN permission_mode TEXT;
    `,
  },
  {
    id: 23,
    name: "session-queue",
    // EPIC-P15 T15.3: prompts queued while a turn runs; survive a hub restart (K7).
    sql: `
      CREATE TABLE session_queue (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        text TEXT NOT NULL,
        attachments TEXT,
        actor TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX session_queue_session ON session_queue (session_id, created_at);
    `,
  },
  {
    id: 24,
    name: "session-title-source",
    // EPIC-P15 T15.5: auto | ai | manual — a person's rename is never overwritten.
    sql: `
      ALTER TABLE sessions ADD COLUMN title_source TEXT NOT NULL DEFAULT 'auto';
    `,
  },
  {
    id: 26,
    name: "session-persistent-worker",
    // ADR-0050/BUG-0092: K7-Recovery ruft adapter.recover() nur für offene
    // Züge oder Sessions mit persistentem Adapter-Prozess — das Flag muss
    // den Hub-Crash überleben.
    sql: `
      ALTER TABLE sessions ADD COLUMN persistent_worker INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 30,
    name: "session-workspace-mode",
    // EPIC-P38 T38.1 (ADR-0057): belegter Arbeitsort je Session. Migrationsregel:
    // ein gesetzter worktree_sha belegt "worktree"; alles andere bleibt NULL
    // (= "unknown", sichtbarer Klärungsbedarf) — nichts wird geraten.
    sql: `
      ALTER TABLE sessions ADD COLUMN workspace_mode TEXT;
      ALTER TABLE sessions ADD COLUMN workspace_baseline TEXT;
      UPDATE sessions SET workspace_mode = 'worktree' WHERE worktree_sha IS NOT NULL;
      CREATE TABLE checkout_leases (
        checkout_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        generation INTEGER NOT NULL,
        acquired_at TEXT NOT NULL
      );
    `,
  },
  {
    id: 33,
    name: "session-auto-resume-on-limit",
    // ADR-0076 Nachtrag (Limit-Wiederaufnahme): ausdrückliche Nutzer-Option
    // je Session — nach einem Kontingent-/Rate-Limit automatisch fortsetzen.
    sql: `ALTER TABLE sessions ADD COLUMN auto_resume_on_limit INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    id: 35,
    name: "queue-position",
    // ADR-0085: die Warteschlange war rein zeitbestellt (created_at). Jetzt darf der
    // Nutzer einen vorgemerkten Prompt nach vorn oder nach hinten setzen und ihn
    // nachtraeglich bearbeiten — dafuer braucht die Reihenfolge eine eigene Spalte.
    // Aufwaertsgang: bestehende Eintraege bekommen ihre bisherige Reihenfolge.
    sql: `
      ALTER TABLE session_queue ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
      UPDATE session_queue SET position = (
        SELECT rn FROM (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY created_at ASC, id ASC) AS rn
          FROM session_queue
        ) ranked WHERE ranked.id = session_queue.id
      );
      CREATE INDEX IF NOT EXISTS session_queue_order ON session_queue (session_id, position, created_at);
    `,
  },
  {
    id: 41,
    name: "session-origin-and-focus",
    sql: `
      ALTER TABLE sessions ADD COLUMN origin_intent TEXT;
      ALTER TABLE sessions ADD COLUMN focus TEXT;
      ALTER TABLE sessions ADD COLUMN handover_from TEXT;
    `,
  },
  {
    id: 45,
    name: "session-inputs-hash-and-state",
    // EPIC-P117 T117.4 (ADR-0155 §2): die Auftrags-ID einer Einmalwahl trägt den Hash ihrer Anfrage
    // (Text, Anhänge, Modell) und ihren Stand — die Zeile entsteht vor jeder Wirkung als `pending`.
    // Altbestand: kein Hash („Hash unbekannt", verhält sich wie bisher) und `accepted`, weil die
    // Zeile bisher erst nach positivem Ack entstand.
    sql: `
      ALTER TABLE session_inputs ADD COLUMN content_hash TEXT;
      ALTER TABLE session_inputs ADD COLUMN state TEXT NOT NULL DEFAULT 'accepted';
    `,
  },
  {
    id: 47,
    name: "session-efforts",
    // EPIC-P122 (ADR-0158): die Effort-Stufe einer Session; keine Zeile = Standard des Anbieters. Eigene Tabelle statt
    // einer Spalte an `sessions`: eine geänderte CREATE-Zeile im Schema-Snapshot zählt als verlorene Zeile und
    // höbe die Hauptversion (docs/releases.md) — eine neue Tabelle ist rein additiv.
    sql: `
      CREATE TABLE session_efforts (
        session_id TEXT PRIMARY KEY,
        effort TEXT NOT NULL
      );
    `,
  },
  {
    id: 48,
    name: "session-done",
    // EPIC-P123 (ADR-0162): „erledigt“ je Session; wie session_efforts eine eigene Tabelle, damit die
    // CREATE-Zeile von `sessions` im Schema-Snapshot unverändert bleibt.
    sql: `
      CREATE TABLE session_done (
        session_id TEXT PRIMARY KEY,
        done_at TEXT NOT NULL,
        actor TEXT
      );
    `,
  },
];
