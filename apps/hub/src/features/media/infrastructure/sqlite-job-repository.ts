import type { MediaDb, MediaJobRepository } from "../application/ports.ts";

export function createSqliteMediaJobs(db: MediaDb): MediaJobRepository {
  return {
    insert(id, createdAt, state) {
      db.prepare("INSERT INTO media_jobs (id, created_at, state) VALUES (?, ?, ?)").run(id, createdAt, state);
    },
    state(id) {
      return (db.prepare("SELECT state FROM media_jobs WHERE id = ?").get(id) as { state: string } | undefined)?.state;
    },
    recentStates(limit) {
      return (db.prepare("SELECT state FROM media_jobs ORDER BY created_at DESC LIMIT ?").all(limit) as { state: string }[]).map((r) => r.state);
    },
    allStates() {
      return (db.prepare("SELECT state FROM media_jobs ORDER BY created_at").all() as { state: string }[]).map((r) => r.state);
    },
    saveState(id, state) {
      db.prepare("UPDATE media_jobs SET state = ? WHERE id = ?").run(state, id);
    },
    remove(id) {
      db.prepare("DELETE FROM media_jobs WHERE id = ?").run(id);
    },
  };
}
