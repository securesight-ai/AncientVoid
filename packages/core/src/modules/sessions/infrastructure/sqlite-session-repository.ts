/**
 * EPIC-P101 T101.19 — SessionRepository über SQLite.
 */
import type { SessionRecord } from "@ancientvoid/contracts";
import type { HubDatabase } from "../../../platform/index.ts";
import type { SessionRepository } from "../application/ports.ts";
import { persistRecord, rowToRecord, type SessionRow } from "../session-row.ts";

export class SqliteSessionRepository implements SessionRepository {
  private readonly db: HubDatabase;

  constructor(db: HubDatabase) {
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
