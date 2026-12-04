import { VAULT_ROOT_KEY } from "@ancientvoid/contracts";
import type { VaultRootRepository } from "../application/ports.ts";
import type { VaultDb } from "./migrate.ts";

/** Dual-Write auf Legacy-`config`, damit code.routes `vault=1` weiter liest. */
export interface LegacySettingsMirror {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

export class SqliteVaultRootRepository implements VaultRootRepository {
  private readonly db: VaultDb;
  private readonly legacy: LegacySettingsMirror | null;

  constructor(db: VaultDb, legacy: LegacySettingsMirror | null = null) {
    this.db = db;
    this.legacy = legacy;
  }

  getRoot(): string | null {
    const row = this.db.prepare("SELECT value FROM vault_settings WHERE key = ?").get("root") as
      | { value: string }
      | undefined;
    if (row) return row.value;
    return this.legacy?.get(VAULT_ROOT_KEY) ?? null;
  }

  setRoot(path: string | null): void {
    if (path === null) {
      this.db.prepare("DELETE FROM vault_settings WHERE key = ?").run("root");
    } else {
      this.db
        .prepare(
          "INSERT INTO vault_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        )
        .run("root", path);
    }
    this.legacy?.set(VAULT_ROOT_KEY, path);
  }
}
