import { VAULT_ROOT_KEY } from "@ancientvoid/contracts";

/** Minimale DB-Oberfläche (HubDatabase / DatabaseSync-kompatibel). */
export interface VaultDb {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): unknown;
  };
}

/**
 * Eigene Tabelle + Migration vom Legacy-Key `vault.root` in `config`
 * (Bestands-DBs ohne Datenverlust).
 */
export function migrateVault(db: VaultDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vault_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const existing = db.prepare("SELECT value FROM vault_settings WHERE key = ?").get("root") as
    | { value: string }
    | undefined;
  if (existing) return;
  const legacy = db.prepare("SELECT value FROM config WHERE key = ?").get(VAULT_ROOT_KEY) as
    | { value: string }
    | undefined;
  if (legacy?.value != null) {
    db.prepare("INSERT INTO vault_settings (key, value) VALUES (?, ?)").run("root", legacy.value);
  }
}
