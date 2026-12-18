import type { AccessItemRecord, AccessScanRecord, AccessStore, AccessWatchDb } from "../application/ports.ts";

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
