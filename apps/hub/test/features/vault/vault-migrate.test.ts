import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VAULT_ROOT_KEY } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { migrateVault } from "../../../src/features/vault/infrastructure/migrate.ts";
import { SqliteVaultRootRepository } from "../../../src/features/vault/infrastructure/sqlite-root-repository.ts";

describe("vault migrate + SqliteVaultRootRepository (T101.14)", () => {
  it("übernimmt Legacy vault.root und dual-schreibt Settings für code.routes", () => {
    const dir = mkdtempSync(join(tmpdir(), "av-vault-mig-"));
    try {
      const db = new HubDatabase(join(dir, "hub.db"));
      const settings = new SettingsStore(db);
      settings.set(VAULT_ROOT_KEY, "/alt/vault");
      migrateVault(db);
      const repo = new SqliteVaultRootRepository(db, settings);
      expect(repo.getRoot()).toBe("/alt/vault");
      repo.setRoot("/neu/vault");
      expect(repo.getRoot()).toBe("/neu/vault");
      expect(settings.get(VAULT_ROOT_KEY)).toBe("/neu/vault");
      const row = db.prepare("SELECT value FROM vault_settings WHERE key = ?").get("root") as { value: string };
      expect(row.value).toBe("/neu/vault");
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
