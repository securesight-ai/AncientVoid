import { describe, expect, it } from "vitest";
import { mkdirSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../src/composition/db.ts";

describe("HubDatabase", () => {
  it("runs migrations idempotently", () => {
    const db = new HubDatabase(":memory:");
    const rows = db.prepare("SELECT COUNT(*) as c FROM _migrations").all() as { c: number }[];
    expect(rows[0]!.c).toBeGreaterThan(0);
    db.close();
  });

  it("creates sessions/device_tokens/config tables", () => {
    const db = new HubDatabase(":memory:");
    for (const t of ["sessions", "device_tokens", "config"]) {
      const row = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .get(t) as { name: string } | undefined;
      expect(row?.name).toBe(t);
    }
    db.close();
  });

  it("migration 2 adds cost_usd and updated_at to sessions (T1.5)", () => {
    const db = new HubDatabase(":memory:");
    const columns = (db.prepare("PRAGMA table_info(sessions)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).toContain("cost_usd");
    expect(columns).toContain("updated_at");
    db.close();
  });

  it("keeps database files and newly created directories private under umask 0022 without changing existing directory modes", async () => {
    const root = await mkdtemp(join(tmpdir(), "ancientvoid-db-mode-"));
    const dataDir = join(root, "new", "data");
    const previousUmask = process.umask(0o022);
    let db: HubDatabase | undefined;
    let sharedDb: HubDatabase | undefined;
    try {
      db = new HubDatabase(join(dataDir, "hub.db"));
      db.prepare("PRAGMA wal_autocheckpoint = 0").run();
      db.prepare("INSERT INTO config (key, value) VALUES (?, ?)").run("permission-probe", "private");

      expect(statSync(dataDir).mode & 0o777).toBe(0o700);
      expect(statSync(join(dataDir, "hub.db")).mode & 0o777).toBe(0o600);
      expect(statSync(join(dataDir, "hub.db-wal")).mode & 0o777).toBe(0o600);
      expect(statSync(join(dataDir, "hub.db-shm")).mode & 0o777).toBe(0o600);

      const sharedDir = join(root, "shared");
      mkdirSync(sharedDir, { mode: 0o755 });
      sharedDb = new HubDatabase(join(sharedDir, "hub.db"));
      expect(statSync(sharedDir).mode & 0o777).toBe(0o755);
      expect(statSync(join(sharedDir, "hub.db")).mode & 0o777).toBe(0o600);
    } finally {
      sharedDb?.close();
      db?.close();
      process.umask(previousUmask);
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

/* EPIC-P106 T106.42: die Token-Verfahren (issue/verify/revoke, nur Hashes gespeichert) wohnen im
   Feature `identity` und werden dort getestet: apps/hub/test/features/identity/tokens.test.ts. */
