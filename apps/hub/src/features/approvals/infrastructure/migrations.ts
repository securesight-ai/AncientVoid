/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `approvals` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const approvalsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 4,
    name: "approval-queue",
    sql: `
      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        class TEXT NOT NULL,
        action TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL,
        timeout_at TEXT NOT NULL,
        status TEXT NOT NULL,
        reason_required INTEGER NOT NULL DEFAULT 0,
        reason TEXT,
        decided_at TEXT,
        decided_by_label TEXT,
        signature TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);
      CREATE INDEX IF NOT EXISTS idx_approvals_session ON approvals(session_id);
    `,
  },
  {
    id: 12,
    name: "pending-operations",
    sql: `
      CREATE TABLE operations (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        revision INTEGER NOT NULL,
        actor TEXT,
        state TEXT NOT NULL,
        outcome TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_operations_state ON operations(state);
      ALTER TABLE approvals ADD COLUMN payload_hash TEXT;
    `,
  },
  {
    id: 13,
    name: "operation-response",
    // T7.2: what the human answered (e.g. to a provider question) — kept
    // apart from the immutable, hashed payload.
    sql: `ALTER TABLE operations ADD COLUMN response TEXT;`,
  },
  {
    id: 16,
    name: "approval-assessment",
    // T7.9 (ADR-0024): the gatekeeper's label next to a tool approval.
    sql: `ALTER TABLE approvals ADD COLUMN assessment TEXT;`,
  },
];
