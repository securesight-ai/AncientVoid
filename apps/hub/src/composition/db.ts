import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { MIGRATIONS, type Migration } from "./migrations.ts";

export type { Migration };

/**
 * EPIC-P106 T106.65 — SQLite-Verbindung und Migrations-Runner des Hubs (vorher `core/platform/db.ts`).
 * JSONL bleibt die Quelle der Wahrheit für Ereignisse (ADR-P0-2); SQLite hält Indizes und veränderlichen
 * Zustand. Die Migrationen selbst liegen bei den Features, die die Tabellen besitzen
 * (`features/<f>/infrastructure/migrations.ts`), und werden in `migrations.ts` zusammengesetzt.
 */

export class HubDatabase {
  private readonly db: DatabaseSync;
  readonly path: string;

  constructor(path: string, migrations: readonly Migration[] = MIGRATIONS) {
    this.path = path;
    if (path === ":memory:") {
      this.db = new DatabaseSync(path);
      this.db.exec("PRAGMA journal_mode = WAL;");
      this.db.exec("PRAGMA foreign_keys = ON;");
      this.migrate(migrations);
      return;
    }

    // The database stores Fleet bearer credentials. New directories and the
    // SQLite files stay private without changing an existing shared parent.
    const previousUmask = process.umask(0o077);
    let db: DatabaseSync | undefined;
    try {
      const directory = dirname(resolve(path));
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      db = new DatabaseSync(path);
      this.db = db;
      // BUG-0320: deleted rows (a sent queue entry, say) are overwritten, not just unlinked.
      this.db.exec("PRAGMA secure_delete = ON;");
      this.db.exec("PRAGMA journal_mode = WAL;");
      this.db.exec("PRAGMA foreign_keys = ON;");
      chmodSync(path, 0o600);
      for (const suffix of ["-wal", "-shm"]) {
        try {
          chmodSync(`${path}${suffix}`, 0o600);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      this.migrate(migrations);
    } catch (error) {
      db?.close();
      throw error;
    } finally {
      process.umask(previousUmask);
    }
  }

  private migrate(migrations: readonly Migration[] = MIGRATIONS): void {
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)",
    );
    const applied = new Set(
      (
        this.db.prepare("SELECT id FROM _migrations").all() as { id: number }[]
      ).map((r) => r.id),
    );
    for (const m of migrations) {
      if (applied.has(m.id)) continue;
      this.db.exec("BEGIN");
      try {
        this.db.exec(m.sql);
        this.db
          .prepare("INSERT INTO _migrations (id, name, applied_at) VALUES (?, ?, ?)")
          .run(m.id, m.name, new Date().toISOString());
        this.db.exec("COMMIT");
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    }
  }

  prepare(sql: string) {
    return this.db.prepare(sql);
  }

  /** Mehranweisungs-SQL (Migrationen, Cache-Räumung); Parameter sind nicht bindbar. */
  exec(sql: string) {
    this.db.exec(sql);
  }

  close(): void {
    this.db.close();
  }
}
