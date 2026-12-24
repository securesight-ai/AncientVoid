import { AccessProposalRecord } from "@ancientvoid/contracts";
import type { AccessItemRecord, AccessProposalStore, AccessScanRecord, AccessStore, AccessWatchDb } from "../application/ports.ts";

interface ItemRow {
  kind: AccessItemRecord["kind"];
  path: string;
  name: string;
  mode: string;
  warnings: string;
  first_seen: string;
}

export function createSqliteAccessStore(db: AccessWatchDb): AccessStore {
  return {
    scan(): AccessScanRecord | undefined {
      const row = db.prepare("SELECT baseline_at, last_run_at, complete, unreadable FROM access_scans WHERE id = 1").get() as
        | { baseline_at: string; last_run_at: string; complete: number; unreadable: number }
        | undefined;
      return row && { baselineAt: row.baseline_at, lastRunAt: row.last_run_at, complete: row.complete === 1, unreadable: row.unreadable };
    },
    presentItems() {
      const rows = db.prepare("SELECT kind, path, name, mode, warnings, first_seen FROM access_items WHERE present = 1 ORDER BY kind, path, name").all() as ItemRow[];
      return rows.map((r) => ({ kind: r.kind, path: r.path, name: r.name, mode: r.mode, warnings: r.warnings, firstSeen: r.first_seen }));
    },
    knownIdentities() {
      return db.prepare("SELECT kind, path, name FROM access_items").all() as { kind: string; path: string; name: string }[];
    },
    recordRun(items, complete, unreadable, now) {
      db.exec("BEGIN");
      try {
        // A complete run knows what is gone; a partial one must not forget anything.
        if (complete) db.exec("UPDATE access_items SET present = 0");
        const upsert = db.prepare(
          "INSERT INTO access_items (kind, path, name, mode, warnings, first_seen, present) VALUES (?, ?, ?, ?, ?, ?, 1) " +
            "ON CONFLICT (kind, path, name) DO UPDATE SET mode = excluded.mode, warnings = excluded.warnings, present = 1",
        );
        for (const item of items) upsert.run(item.kind, item.path, item.name, item.mode, item.warnings.join(","), now);
        db.prepare(
          "INSERT INTO access_scans (id, baseline_at, last_run_at, complete, unreadable) VALUES (1, ?, ?, ?, ?) " +
            "ON CONFLICT (id) DO UPDATE SET last_run_at = excluded.last_run_at, complete = excluded.complete, unreadable = excluded.unreadable",
        ).run(now, now, complete ? 1 : 0, unreadable);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}

/** EPIC-P124 T124.4 (ADR-0166, K7): the proposals live in the hub's database; a row is the record as JSON. */
export function createSqliteProposalStore(db: AccessWatchDb): AccessProposalStore {
  // Zod verifies the row here; the cast only names what the statement selects.
  const read = (row: unknown) => AccessProposalRecord.parse(JSON.parse((row as { record: string }).record));
  const store: AccessProposalStore = {
    byNameTarget(name, target) {
      const row = db.prepare("SELECT record FROM access_proposals WHERE name = ? AND target = ?").get(name, target);
      return row === undefined ? undefined : read(row);
    },
    get(id) {
      const row = db.prepare("SELECT record FROM access_proposals WHERE id = ?").get(id);
      return row === undefined ? undefined : read(row);
    },
    create(record) {
      try {
        db.prepare("INSERT INTO access_proposals (id, name, target, state, updated_at, record) VALUES (?, ?, ?, ?, ?, ?)").run(record.id, record.name, record.target, record.state, record.updatedAt, JSON.stringify(record));
        return record;
      } catch (err) {
        // Only the name with that target having appeared since the lookup is expected; anything else is a fault.
        if (store.byNameTarget(record.name, record.target) === undefined) throw err;
        return undefined;
      }
    },
    save(record) {
      db.prepare("UPDATE access_proposals SET state = ?, updated_at = ?, record = ? WHERE id = ?").run(record.state, record.updatedAt, JSON.stringify(record), record.id);
    },
    list() {
      const rows = db.prepare("SELECT record FROM access_proposals ORDER BY updated_at DESC, id").all();
      return rows.map(read);
    },
  };
  return store;
}
