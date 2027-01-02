/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `push` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const pushMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 19,
    name: "push-subscriptions",
    // T8.3 (ADR-0026): Web Push per device — opaque ids only.
    sql: `
      CREATE TABLE push_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        device TEXT,
        created_at TEXT NOT NULL,
        quiet TEXT,
        done INTEGER NOT NULL DEFAULT 0,
        last_ok_at TEXT,
        last_error TEXT,
        last_error_at TEXT,
        gone INTEGER NOT NULL DEFAULT 0,
        last_notification_id INTEGER NOT NULL DEFAULT 0
      );
    `,
  },
  {
    id: 56,
    name: "push-subscription-host",
    // Über welche Hub-Adresse sich das Gerät angemeldet hat (Vorrangweg, `push.preferredHosts`).
    sql: `ALTER TABLE push_subscriptions ADD COLUMN host TEXT;`,
  },
];
