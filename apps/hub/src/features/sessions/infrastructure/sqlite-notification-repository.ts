import type { NotificationRepository, NotificationRow, SessionsDb } from "../application/ports.ts";

export function createSqliteNotifications(db: SessionsDb): NotificationRepository {
  return {
    insert(n) {
      const res = db
        .prepare("INSERT INTO notifications (session_id, level, title, detail, kind, created_at, action, message_key, params) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(n.sessionId, n.level, n.title, n.detail, n.kind, n.createdAt, n.action, n.messageKey, n.params);
      return Number(res.lastInsertRowid);
    },
    prune(olderThan) {
      db.prepare("DELETE FROM notifications WHERE created_at < ?").run(olderThan);
    },
    recent(afterId, since, limit) {
      const rows = db.prepare("SELECT * FROM notifications WHERE id > ? AND created_at >= ? ORDER BY id DESC LIMIT ?").all(afterId, since, limit) as {
        id: number; session_id: string; level: NotificationRow["level"]; title: string; detail: string | null; kind: string;
        created_at: string; action: string | null; message_key: string | null; params: string | null;
      }[];
      return rows.map((r) => ({ id: r.id, sessionId: r.session_id, level: r.level, title: r.title, detail: r.detail, kind: r.kind, createdAt: r.created_at, action: r.action, messageKey: r.message_key, params: r.params }));
    },
    lastId() {
      return (db.prepare("SELECT MAX(id) AS id FROM notifications").get() as { id: number | null }).id;
    },
    told(sessionId, kind, name) {
      return db.prepare("SELECT 1 FROM notifications WHERE session_id = ? AND kind = ? AND json_extract(params, '$.name') = ? LIMIT 1").get(sessionId, kind, name) !== undefined;
    },
  };
}
