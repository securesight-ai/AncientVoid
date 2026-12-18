import type { DesktopActionRepository, DesktopDb } from "../application/ports.ts";

export function createSqliteDesktopActions(db: DesktopDb): DesktopActionRepository {
  return {
    insert(id, companion, createdAt, state, text) {
      db.prepare("INSERT INTO desktop_actions (id, companion, created_at, state, text) VALUES (?, ?, ?, ?, ?)").run(id, companion, createdAt, state, text);
    },
    forCompanion(companion) {
      return db.prepare("SELECT state, text FROM desktop_actions WHERE companion = ? ORDER BY created_at").all(companion) as { state: string; text: string | null }[];
    },
    state(id) {
      return (db.prepare("SELECT state FROM desktop_actions WHERE id = ?").get(id) as { state: string } | undefined)?.state;
    },
    recentStates(limit) {
      return (db.prepare("SELECT state FROM desktop_actions ORDER BY created_at DESC LIMIT ?").all(limit) as { state: string }[]).map((r) => r.state);
    },
    allStates() {
      return (db.prepare("SELECT state FROM desktop_actions").all() as { state: string }[]).map((r) => r.state);
    },
    saveState(id, state) {
      db.prepare("UPDATE desktop_actions SET state = ? WHERE id = ?").run(state, id);
    },
    clearText(id) {
      db.prepare("UPDATE desktop_actions SET text = NULL WHERE id = ?").run(id);
    },
  };
}
