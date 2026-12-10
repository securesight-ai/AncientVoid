/**
 * EPIC-P101 T101.19 / P106 T106.63 — SessionRepository über SQLite.
 * Composition reicht SessionsDb (HubDatabase); kein Platform-Import.
 */
import type { SessionRecord } from "@ancientvoid/contracts";
import type { SessionRepository, SessionsDb } from "../application/ports.ts";
import { persistRecord, rowToRecord, type SessionRow } from "../application/session-row.ts";

export class SqliteSessionRepository implements SessionRepository {
  private readonly db: SessionsDb;

  constructor(db: SessionsDb) {
    this.db = db;
  }

  list(): SessionRecord[] {
    return (
      this.db
        .prepare("SELECT * FROM sessions ORDER BY created_at DESC")
        .all() as unknown as SessionRow[]
    ).map(rowToRecord);
  }

  get(sessionId: string): SessionRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM sessions WHERE id = ?")
      .get(sessionId) as unknown as SessionRow | undefined;
    return row ? rowToRecord(row) : undefined;
  }

  persist(record: SessionRecord): void {
    persistRecord(this.db, record);
  }
}
