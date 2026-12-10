/**
 * T106.62: SQLite-Queue-Hülle. Bleibt in application/, weil Kern die Manager-Kette
 * noch hält (verdrahtung: kein core→infrastructure). Nach T106.63/64 → infrastructure/.
 */
import { randomUUID } from "node:crypto";
import { SessionQueue, type QueuedPrompt, type SessionQueueStore } from "../domain/session-queue.ts";
import type { Clock, IdFactory } from "../domain/clock.ts";

export { SessionQueue, type QueuedPrompt } from "../domain/session-queue.ts";

/** Datenbankgriff für die Prompt-Warteschlange (Composition reicht HubDatabase). */
export interface SessionsDb {
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}

interface QueueRow {
  id: string;
  session_id: string;
  text: string;
  attachments: string | null;
  actor: string | null;
  created_at: string;
  position: number;
}

/** Wanduhr + UUID für Composition außerhalb der Domain. */
export const systemClock: Clock = {
  nowMs: () => Date.now(),
  nowIso: () => new Date().toISOString(),
};

const cryptoIds: IdFactory = {
  newId: () => randomUUID(),
};

/** SQLite-Persistenz der Prompt-Warteschlange (K7) — infrastructure, nicht Domain. */
class SqliteSessionQueueStore implements SessionQueueStore {
  private readonly db: SessionsDb;

  constructor(db: SessionsDb) {
    this.db = db;
  }

  maxPosition(sessionId: string): number {
    const row = this.db.prepare("SELECT MAX(position) AS p FROM session_queue WHERE session_id = ?").get(sessionId) as { p: number | null };
    return row?.p ?? -1;
  }

  insert(item: QueuedPrompt): void {
    this.db
      .prepare("INSERT INTO session_queue (id, session_id, text, attachments, actor, created_at, position) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(item.id, item.sessionId, item.text, item.attachments ? JSON.stringify(item.attachments) : null, item.actor, item.createdAt, item.position);
  }

  list(sessionId: string): QueuedPrompt[] {
    const rows = this.db
      .prepare("SELECT * FROM session_queue WHERE session_id = ? ORDER BY position ASC, created_at ASC, id ASC")
      .all(sessionId) as unknown as QueueRow[];
    return rows.map(toItem);
  }

  updateText(sessionId: string, id: string, text: string): boolean {
    const res = this.db.prepare("UPDATE session_queue SET text = ? WHERE id = ? AND session_id = ?").run(text, id, sessionId);
    return Number(res.changes) > 0;
  }

  writePositions(sessionId: string, items: readonly QueuedPrompt[]): void {
    const write = this.db.prepare("UPDATE session_queue SET position = ? WHERE id = ? AND session_id = ?");
    this.db.prepare("BEGIN").run();
    try {
      items.forEach((q, i) => write.run(i, q.id, sessionId));
      this.db.prepare("COMMIT").run();
    } catch (err) {
      this.db.prepare("ROLLBACK").run();
      throw err;
    }
  }

  count(sessionId: string): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM session_queue WHERE session_id = ?").get(sessionId) as { n: number }).n;
  }

  delete(sessionId: string, id: string): boolean {
    const res = this.db.prepare("DELETE FROM session_queue WHERE id = ? AND session_id = ?").run(id, sessionId);
    return Number(res.changes) > 0;
  }

  deleteAll(sessionId: string): void {
    this.db.prepare("DELETE FROM session_queue WHERE session_id = ?").run(sessionId);
  }

  sessionIds(): string[] {
    return (this.db.prepare("SELECT DISTINCT session_id FROM session_queue").all() as { session_id: string }[]).map((r) => r.session_id);
  }
}

/** Hub-Verdrahtung: SQLite-Store + Systemuhr + crypto-IDs. */
export function createSessionQueue(db: SessionsDb, clock: Clock = systemClock, ids: IdFactory = cryptoIds): SessionQueue {
  return new SessionQueue(new SqliteSessionQueueStore(db), clock, ids);
}

function toItem(row: QueueRow): QueuedPrompt {
  const item: QueuedPrompt = {
    id: row.id,
    sessionId: row.session_id,
    text: row.text,
    actor: row.actor,
    createdAt: row.created_at,
    position: row.position,
  };
  if (row.attachments) item.attachments = JSON.parse(row.attachments) as NonNullable<QueuedPrompt["attachments"]>;
  return item;
}
