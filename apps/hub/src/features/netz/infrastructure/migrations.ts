/**
 * EPIC-P110 T110.3 — die Migrationen der Tabellen von `netz` (ADR-0173). Die Ids sind global und gehören zur
 * Tabelle `_migrations` bestehender Datenbanken; `composition/migrations.ts` setzt sie in Id-Reihenfolge zusammen.
 */
export const netzMigrations: ReadonlyArray<{ readonly id: number; readonly name: string; readonly sql: string }> = [
  {
    id: 50,
    name: "netz-abzug",
    sql: `
      CREATE TABLE IF NOT EXISTS netz_host (
        host TEXT PRIMARY KEY,
        erst INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS netz_abzug (
        host TEXT NOT NULL,
        modus TEXT NOT NULL,
        ts INTEGER NOT NULL,
        interval_sec INTEGER NOT NULL,
        abzug TEXT NOT NULL,
        PRIMARY KEY (host, modus)
      );
      CREATE TABLE IF NOT EXISTS netz_ausfall (
        host TEXT PRIMARY KEY,
        ts INTEGER NOT NULL,
        fehler TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS netz_dienst (
        host TEXT NOT NULL,
        id TEXT NOT NULL,
        art TEXT NOT NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        seit_ms INTEGER,
        ram_bytes INTEGER,
        cpu_percent REAL,
        exit_code INTEGER,
        beendet_ms INTEGER,
        cpu_ns INTEGER,
        cpu_ts INTEGER,
        PRIMARY KEY (host, id)
      );
      CREATE TABLE IF NOT EXISTS netz_socket (
        host TEXT NOT NULL,
        protokoll TEXT NOT NULL,
        adresse TEXT NOT NULL,
        port INTEGER NOT NULL,
        welt INTEGER NOT NULL,
        prozess TEXT,
        pid INTEGER,
        PRIMARY KEY (host, protokoll, adresse, port)
      );
      CREATE TABLE IF NOT EXISTS netz_stempel (
        host TEXT NOT NULL,
        kennung TEXT NOT NULL,
        zeit_ms INTEGER,
        bytes INTEGER,
        inhalt TEXT,
        fehler TEXT,
        PRIMARY KEY (host, kennung)
      );
      CREATE TABLE IF NOT EXISTS netz_raid_fehler (
        host TEXT NOT NULL,
        name TEXT NOT NULL,
        ebene TEXT,
        aktive INTEGER,
        mitglieder INTEGER,
        seit_ms INTEGER NOT NULL,
        PRIMARY KEY (host, name)
      );
      CREATE TABLE IF NOT EXISTS netz_soll_abweichung (
        host TEXT NOT NULL,
        dienst TEXT NOT NULL,
        seit_ms INTEGER NOT NULL,
        PRIMARY KEY (host, dienst)
      );
    `,
  },
  {
    id: 51,
    name: "netz-leserate",
    sql: `
      CREATE TABLE IF NOT EXISTS netz_leserate (
        host TEXT NOT NULL,
        pfad TEXT NOT NULL,
        ts INTEGER NOT NULL,
        mtime_ms INTEGER,
        bytes INTEGER,
        mount TEXT,
        bytes_pro_sek INTEGER NOT NULL,
        PRIMARY KEY (host, pfad, ts)
      );
    `,
  },
  {
    id: 52,
    name: "netz-traum",
    sql: `
      CREATE TABLE IF NOT EXISTS netz_traum_lauf (
        datum TEXT PRIMARY KEY,
        ts INTEGER NOT NULL,
        befunde INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS netz_traum_aktion (
        id TEXT PRIMARY KEY,
        datum TEXT NOT NULL,
        ts INTEGER NOT NULL,
        art TEXT NOT NULL,
        ziel TEXT NOT NULL,
        ausloeser TEXT NOT NULL,
        zustand TEXT NOT NULL,
        ausgabe TEXT NOT NULL
      );
    `,
  },
  {
    id: 53,
    name: "netz-gemeldet",
    sql: `
      CREATE TABLE IF NOT EXISTS netz_gemeldet (
        key TEXT PRIMARY KEY,
        host TEXT NOT NULL,
        ts INTEGER NOT NULL
      );
    `,
  },
];
