/**
 * EPIC-P117 T117.4 — SQLite-Fassung der Auftrags-IDs (`session_inputs`): gesehen, und für die
 * Einmalwahl Hash und Stand (ADR-0155 §2). SQL gehört in die Infrastruktur — die Anwendung
 * spricht den Hafen `SessionInputs`.
 */
import type { SessionInputs, SessionsDb } from "../application/ports.ts";
import type { InputRow } from "../domain/turn-choice.ts";

class SqliteSessionInputs implements SessionInputs {
  private readonly db: SessionsDb;

  constructor(db: SessionsDb) {
    this.db = db;
  }

  seen(sessionId: string, inputId: string): boolean {
    return this.row(sessionId, inputId) !== undefined;
  }

  commit(sessionId: string, inputId: string): void {
    this.db
      .prepare("INSERT OR IGNORE INTO session_inputs (session_id, input_id, applied_at) VALUES (?, ?, ?)")
      .run(sessionId, inputId, new Date().toISOString());
  }

  row(sessionId: string, inputId: string): InputRow | undefined {
    return this.db
      .prepare("SELECT content_hash, state FROM session_inputs WHERE session_id = ? AND input_id = ?")
      .get(sessionId, inputId) as InputRow | undefined;
  }

  claim(sessionId: string, inputId: string, contentHash: string): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO session_inputs (session_id, input_id, applied_at, content_hash, state) VALUES (?, ?, ?, ?, 'pending')
         ON CONFLICT (session_id, input_id) DO UPDATE SET applied_at = excluded.applied_at, content_hash = excluded.content_hash, state = 'pending'
         WHERE session_inputs.state = 'failed'`,
      )
      .run(sessionId, inputId, new Date().toISOString(), contentHash);
    return Number(result.changes) > 0;
  }

  settle(sessionId: string, inputId: string, state: "accepted" | "failed"): void {
    this.db
      .prepare("UPDATE session_inputs SET state = ?, applied_at = ? WHERE session_id = ? AND input_id = ? AND state = 'pending'")
      .run(state, new Date().toISOString(), sessionId, inputId);
  }
}

/** Hub-Verdrahtung: die SQLite-Fassung der Auftrags-IDs. */
export function createSessionInputs(db: SessionsDb): SessionInputs {
  return new SqliteSessionInputs(db);
}
