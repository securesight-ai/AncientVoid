/**
 * EPIC-P106 T106.2 — Riegel 5: DB-Schema-Snapshot. Der Umzug der Module aus `packages/core` verteilt ihre
 * Tabellen und Migrationen auf die Features; das Schema, das dabei entsteht, muss dasselbe bleiben.
 * `fixtures/db-schema.sql` ist Wächter-Datei (CODEOWNERS) und hält jede Anweisung aus `sqlite_master` fest;
 * `fixtures/db-stand-1088bbeb.sql` ist eine Bestands-DB von dem Stand, an dem das Inventar eingefroren wurde.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { HubDatabase } from "../src/composition/db.ts";
import { MIGRATIONS } from "../src/composition/migrations.ts";
import { describe, expect, it } from "vitest";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
/** Die Anweisungen der Fixture: eine je Zeile, ohne Kommentar und ohne Schluss-Strichpunkt. */
const statements = (text: string) =>
  text.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("--")).map((line) => line.replace(/;$/, ""));

interface Reader {
  prepare(sql: string): { all(...params: unknown[]): unknown[]; get(...params: unknown[]): unknown };
}

/** `sqlite_master` ohne die Objekte, die SQLite selbst anlegt (sqlite_sequence, Autoindizes). */
const OWN_OBJECTS = "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type, name";

/** Das Schema als Text, eine Anweisung je Objekt; Whitespaces zusammengefasst, damit ein Umformatieren nicht zählt. */
const schemaOf = (db: Reader) => (db.prepare(OWN_OBJECTS).all() as { sql: string }[]).map((row) => row.sql.replace(/\s+/g, " ").trim());

/** Zeilen je Tabelle — was nach einem Hochziehen noch da sein muss. */
const rowCounts = (db: Reader) =>
  Object.fromEntries(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map(
      ({ name }) => [name, (db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n],
    ),
  );

describe("DB-Schema-Snapshot (EPIC-P106 T106.2)", () => {
  it("eine frische DB nach allen Migrationen hat genau das Schema des Snapshots", () => {
    const db = new HubDatabase(":memory:");
    try {
      expect(schemaOf(db)).toEqual(statements(readFileSync(fixture("db-schema.sql"), "utf8")));
    } finally {
      db.close();
    }
  });

  it("eine Bestands-DB vom Stand 1088bbeb zieht ohne Datenverlust hoch (AC-P106-3)", () => {
    const dir = mkdtempSync(join(tmpdir(), "av-db-stand-"));
    const path = join(dir, "hub.db");
    try {
      const alt = new DatabaseSync(path);
      alt.exec(readFileSync(fixture("db-stand-1088bbeb.sql"), "utf8"));
      const vorher = rowCounts(alt);
      alt.close();
      // Das Migrationsbuch ist die einzige Tabelle ohne genau eine Zeile; sie wächst beim Hochziehen (IDs: letzter Satz).
      delete vorher._migrations;
      expect(Object.values(vorher).filter((n) => n === 1)).toHaveLength(Object.keys(vorher).length);

      // Öffnen zieht die fehlenden Migrationen nach (HubDatabase migriert im Konstruktor).
      const db = new HubDatabase(path);
      try {
        // Die Datentabellen behalten ihre Zeilen — auch die, deren Schlüssel sich ändert (ADR-0150: rp_id).
        const danach = rowCounts(db);
        delete danach._migrations;
        // Tabellen, die erst nach dem Freezen dazukamen (session_efforts, ADR-0158), entstehen leer.
        for (const neu of Object.keys(danach).filter((name) => !(name in vorher))) {
          expect(danach[neu], neu).toBe(0);
          delete danach[neu];
        }
        expect(danach).toEqual(vorher);
        expect(db.prepare("SELECT device_label, rp_id FROM webauthn_credentials").all()).toEqual([
          { device_label: "pk-webauthn_credentials", rp_id: "" },
        ]);
        // EPIC-P117 T117.4 (ADR-0155 §2): die Auftrags-ID trägt Hash und Stand — Altbestand bleibt
        // „Hash unbekannt" und angenommen, nichts wird geraten.
        expect(db.prepare("SELECT input_id, content_hash, state FROM session_inputs").all()).toEqual([
          { input_id: "pk-session_inputs", content_hash: null, state: "accepted" },
        ]);
        // EPIC-P117 T117.16 (ADR-0155 §6): Modellquelle und übertragene Bytes je Zug — Altbestand trägt
        // beides nicht („nicht vorhanden"), nichts wird geraten.
        expect(db.prepare("SELECT session_id, model_source, bytes FROM turn_metrics").all()).toEqual([
          { session_id: "pk-turn_metrics", model_source: null, bytes: null },
        ]);
        expect(schemaOf(db)).toEqual(statements(readFileSync(fixture("db-schema.sql"), "utf8")));
        expect((db.prepare("SELECT id FROM _migrations ORDER BY id").all() as { id: number }[]).map((row) => row.id)).toEqual(
          MIGRATIONS.map((m) => m.id),
        );
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
