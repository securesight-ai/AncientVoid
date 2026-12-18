import type { DraftRecord, DraftRepository, SessionsDb } from "../application/ports.ts";

export function createSqliteDrafts(db: SessionsDb): DraftRepository {
  return {
    find(sessionId) {
      const row = db.prepare("SELECT * FROM drafts WHERE session_id = ?").get(sessionId) as
        | { text: string; attachment_ids: string; revision: number; updated_at: string; device: string | null }
        | undefined;
      return row && { text: row.text, attachmentIds: row.attachment_ids, revision: row.revision, updatedAt: row.updated_at, device: row.device };
    },
    upsert(sessionId, d: DraftRecord) {
      db.prepare(
        "INSERT INTO drafts (session_id, text, attachment_ids, revision, updated_at, device) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET text = excluded.text, attachment_ids = excluded.attachment_ids, revision = excluded.revision, updated_at = excluded.updated_at, device = excluded.device",
      ).run(sessionId, d.text, d.attachmentIds, d.revision, d.updatedAt, d.device);
    },
  };
}
