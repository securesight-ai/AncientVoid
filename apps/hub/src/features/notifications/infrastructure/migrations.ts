/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `notifications` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const notificationsMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 9,
    name: "notifications",
    sql: `
      CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        level TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    id: 38,
    name: "notification-action",
    // EPIC-P67 T67.6 / ADR-0088: Benachrichtigungen tragen optional einen
    // Aktionsknopf (JSON aus NotificationAction) — erstmalig gebraucht für
    // „Jetzt aktualisieren“ beim Main-Sync (ask-Modus). NULL = keine Aktion,
    // Bestand vor der Migration bleibt unverändert.
    sql: `ALTER TABLE notifications ADD COLUMN action TEXT;`,
  },
  {
    id: 39,
    name: "notification-messagekey-locale",
    // EPIC-P61 T61.7 / ADR-0101: Notify-Store trägt Katalogschlüssel + Params
    // (JSON, K5-klein); Push-Abos tragen ihre Sprache. Deutsche Titel bleiben
    // als Fallback stehen — Bestand vor P61 hat keine Schlüssel (K7 unverändert).
    sql: `
      ALTER TABLE notifications ADD COLUMN message_key TEXT;
      ALTER TABLE notifications ADD COLUMN params TEXT;
      ALTER TABLE push_subscriptions ADD COLUMN locale TEXT;
    `,
  },
];
