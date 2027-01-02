import type { PushDb, PushSubscriptionRecord, PushSubscriptionRepository } from "../application/ports.ts";

interface Row {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  device: string | null;
  created_at: string;
  quiet: string | null;
  done: number;
  last_ok_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  gone: number;
  last_notification_id: number;
  locale: string | null;
  host: string | null;
}

const toRecord = (r: Row): PushSubscriptionRecord => ({
  id: r.id,
  endpoint: r.endpoint,
  p256dh: r.p256dh,
  auth: r.auth,
  device: r.device,
  createdAt: r.created_at,
  quiet: r.quiet,
  done: r.done === 1,
  lastOkAt: r.last_ok_at,
  lastError: r.last_error,
  lastErrorAt: r.last_error_at,
  gone: r.gone === 1,
  lastNotificationId: r.last_notification_id,
  locale: r.locale,
  host: r.host,
});

export function createSqlitePushSubscriptions(db: PushDb): PushSubscriptionRepository {
  return {
    upsert(s) {
      db.prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, device, created_at, quiet, done, gone, last_notification_id, locale, host)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, (SELECT COALESCE(MAX(id), 0) FROM notifications), ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, quiet = excluded.quiet, done = excluded.done, gone = 0, locale = excluded.locale, host = excluded.host`,
      ).run(s.endpoint, s.p256dh, s.auth, s.device, s.createdAt, s.quiet, s.done ? 1 : 0, s.locale, s.host);
    },
    remove(endpoint) {
      return Number(db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint).changes) > 0;
    },
    all() {
      return (db.prepare("SELECT * FROM push_subscriptions ORDER BY id").all() as Row[]).map(toRecord);
    },
    pendingFor(notificationId) {
      return (db.prepare("SELECT * FROM push_subscriptions WHERE gone = 0 AND last_notification_id < ?").all(notificationId) as Row[]).map(toRecord);
    },
    active() {
      return (db.prepare("SELECT * FROM push_subscriptions WHERE gone = 0").all() as Row[]).map(toRecord);
    },
    claim(id, notificationId) {
      db.prepare("UPDATE push_subscriptions SET last_notification_id = MAX(last_notification_id, ?) WHERE id = ?").run(notificationId, id);
    },
    markOk(id, at) {
      db.prepare("UPDATE push_subscriptions SET last_ok_at = ?, last_error = NULL WHERE id = ?").run(at, id);
    },
    markFailed(id, message, at, gone) {
      db.prepare("UPDATE push_subscriptions SET last_error = ?, last_error_at = ?, gone = ? WHERE id = ?").run(message, at, gone ? 1 : 0, id);
    },
  };
}
