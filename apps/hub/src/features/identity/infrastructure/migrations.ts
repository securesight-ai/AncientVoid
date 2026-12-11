/**
 * EPIC-P106 T106.65 — die Migrationen der Tabellen von `identity` (vorher `core/platform/db.ts`).
 * Die Ids bleiben global und unverändert (Tabelle `_migrations` bestehender Datenbanken);
 * `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const identityMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 5,
    name: "webauthn-credentials",
    sql: `
      CREATE TABLE IF NOT EXISTS webauthn_credentials (
        device_label TEXT PRIMARY KEY,
        credential_id TEXT NOT NULL,
        public_key TEXT NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS webauthn_challenges (
        device_label TEXT PRIMARY KEY,
        challenge TEXT NOT NULL,
        purpose TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    id: 32,
    name: "device-token-capabilities",
    // EPIC-P43 T43.10 (ADR-0066): je Token vergebene Fähigkeiten, JSON-Array; NULL = keine.
    sql: `ALTER TABLE device_tokens ADD COLUMN capabilities TEXT;`,
  },
  {
    id: 44,
    name: "webauthn-credential-rp",
    // ADR-0150: ein Passkey je Geräte-Token und Adresse. Der Altbestand gehört zum bisherigen
    // rpId; der Hub trägt ihn beim Start ein, deshalb bleibt rp_id hier erst einmal leer.
    sql: `
      CREATE TABLE webauthn_credentials_rp (device_label TEXT NOT NULL, rp_id TEXT NOT NULL, credential_id TEXT NOT NULL,
        public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, PRIMARY KEY (device_label, rp_id));
      INSERT INTO webauthn_credentials_rp (device_label, rp_id, credential_id, public_key, counter, created_at)
        SELECT device_label, '', credential_id, public_key, counter, created_at FROM webauthn_credentials;
      DROP TABLE webauthn_credentials;
      ALTER TABLE webauthn_credentials_rp RENAME TO webauthn_credentials;
    `,
  },
];
