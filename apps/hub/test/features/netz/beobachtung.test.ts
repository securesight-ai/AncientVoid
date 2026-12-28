/** EPIC-P110 T110.19: die Beobachtung liest das echte Schema, und die Automation entsteht genau einmal. */
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { legeNetzBeobachtungAn, NETZ_BEOBACHTUNG, netzBeobachtungAktion } from "../../../src/composition/netz-beobachtung.ts";
import { AutomationService, defaultAutomationsIo } from "../../../src/features/automations/index.ts";
import { netzMigrations } from "../../../src/features/netz/infrastructure/migrations.ts";

const lauf = promisify(execFile);

async function datenbank() {
  const dir = await mkdtemp(join(tmpdir(), "av-netz-beob-"));
  const db = new DatabaseSync(join(dir, "hub.db"));
  for (const m of netzMigrations) db.exec(m.sql);
  return { dir, db };
}

const heute = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Genau der Aufruf, den die Automation startet. */
async function starte(dir: string): Promise<{ code: number; zeile: Record<string, unknown> }> {
  const [programm, ...argv] = netzBeobachtungAktion(dir, "h").argv;
  const code = await lauf(programm!, argv).then(
    () => 0,
    (error: { code: number }) => error.code,
  );
  const zeilen = (await readFile(join(dir, "netz-beobachtung.jsonl"), "utf8")).trim().split("\n");
  return { code, zeile: JSON.parse(zeilen.at(-1)!) as Record<string, unknown> };
}

describe("Beobachtung der Nächte", () => {
  it("ohne Traumlauf und nächtliche Reihe ein Befund, mit beidem eine gute Nacht", async () => {
    const { dir, db } = await datenbank();
    const schlecht = await starte(dir);
    expect(schlecht.code).toBe(1);
    expect(schlecht.zeile.gruende).toEqual(["kein Traumlauf heute", "nächtliche Reihe des Hosts fehlt oder ist alt"]);

    db.prepare("INSERT INTO netz_traum_lauf (datum, ts, befunde) VALUES (?, ?, ?)").run(heute(), Date.now(), 2);
    db.prepare("INSERT INTO netz_abzug (host, modus, ts, interval_sec, abzug) VALUES ('h', 'nacht', ?, 86400, '')").run(Date.now());
    const gut = await starte(dir);
    expect(gut).toMatchObject({ code: 0, zeile: { ok: true, befunde: 2, inFolge: 1 } });
  });

  it("die Automation entsteht pausiert, einmal — gelöscht bleibt sie weg", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-netz-seed-"));
    const automations = new AutomationService({
      io: defaultAutomationsIo(),
      root: join(dir, "automations"),
      hostId: "h",
      launcher: { launch: async () => ({ ok: true }) },
      prechecker: { run: async () => null },
    });
    const anlegen = () => legeNetzBeobachtungAn({ automations, dataDir: dir, hostId: "h", projectRoots: ["/srv/projekte"], logger: { info: () => {} } });
    anlegen();
    expect(automations.list().map((a) => a.definition)).toMatchObject([{ id: NETZ_BEOBACHTUNG, enabled: false, target: { kind: "script", project: "/srv/projekte" } }]);
    automations.remove(NETZ_BEOBACHTUNG);
    anlegen();
    expect(automations.list()).toEqual([]);
  });
});
