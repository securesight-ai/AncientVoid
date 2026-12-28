/** EPIC-P110 T110.6: die eigene Soll-Datei ersetzt die mitgelieferte — private Pfade bleiben aus dem Repo. */
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { netzSollDatei } from "../../../src/composition/netz.ts";

describe("netz.sollDatei", () => {
  it("liest die eigene Datei; ohne Angabe die mitgelieferte; eine kaputte bricht laut", async () => {
    const pfad = join(await mkdtemp(join(tmpdir(), "av-netz-soll-")), "soll.yaml");
    await writeFile(pfad, "stand: '2026-12-28'\nquelle: lokal\nhosts: [{ id: h, label: H }]\nservices: []\nbackups: []\ndataStores: [{ id: d, host: h, klasse: heiss, pfad: /daten, zugriff: lokal }]\n");
    expect(netzSollDatei(pfad).dataStores.map((d) => d.pfad)).toEqual(["/daten"]);
    expect(netzSollDatei(undefined).dataStores).toEqual([]);
    await writeFile(pfad, "stand: 1\n");
    expect(() => netzSollDatei(pfad)).toThrow(/datenorte/);
  });
});
