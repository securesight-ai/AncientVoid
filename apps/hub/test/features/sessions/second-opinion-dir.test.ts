import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecondOpinionDirs } from "../../../src/features/sessions/infrastructure/second-opinion-dir.ts";

const ID = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
const ANDERE = "b47a1e9c-2d3f-4a5b-9c6d-7e8f9a0b1c2d";

/** Das leere Verzeichnis je Ziel (EPIC-P117 T117.10, ADR-0155 §3 „Ziel“): unter der Ablage, ohne Git, je Anfrage eins. */
describe("Ziel-Verzeichnis der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3)", () => {
  it("legt je Anfrage ein leeres Verzeichnis unter <dataDir>/second-opinion/<requestId> an — ohne Git, derselbe Pfad bei Wiederholung", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "p117-dir-"));
    try {
      const dirs = createSecondOpinionDirs(dataDir, () => undefined);
      const pfad = await dirs.make(ID);
      expect(pfad).toBe(join(dataDir, "second-opinion", ID));
      expect(await readdir(pfad)).toEqual([]);
      expect(await dirs.make(ID)).toBe(pfad);
      expect(await readdir(join(dataDir, "second-opinion"))).toEqual([ID]);
      expect(await dirs.make(ANDERE)).toBe(join(dataDir, "second-opinion", ANDERE));
      expect((await readdir(join(dataDir, "second-opinion"))).sort()).toEqual([ANDERE, ID].sort());
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it("eine Anfrage-ID, die keine UUID ist, bekommt kein Verzeichnis — kein Pfad aus einer Anfrage", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "p117-dir-"));
    try {
      const dirs = createSecondOpinionDirs(dataDir, () => undefined);
      for (const ungueltig of ["..", "../../etc", "", "9f0c3d2e", `${ID}/x`, "C:\\x", "a".repeat(200)]) {
        await expect(dirs.make(ungueltig), ungueltig).rejects.toThrow(/ungültige Anfrage-ID/);
      }
      await expect(readdir(join(dataDir, "second-opinion"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it("entfernt ein Verzeichnis mitsamt Inhalt und meldet einen Fehlschlag, statt zu werfen", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "p117-dir-"));
    try {
      const meldungen: string[] = [];
      const dirs = createSecondOpinionDirs(dataDir, (msg) => meldungen.push(msg));
      const pfad = await dirs.make(ID);
      await writeFile(join(pfad, "datei.txt"), "x");
      await mkdir(join(pfad, "ordner"));
      await dirs.remove(pfad);
      await expect(readdir(pfad)).rejects.toMatchObject({ code: "ENOENT" });
      // Schon weg: kein Fehler, keine Meldung.
      await dirs.remove(pfad);
      expect(meldungen).toEqual([]);
      // Ein Pfad, der kein Ziel-Verzeichnis ist, wird nie entfernt — nur gemeldet.
      const fremd = join(dataDir, "fremd");
      await mkdir(fremd);
      await writeFile(join(fremd, "wichtig.txt"), "bleibt");
      await dirs.remove(fremd);
      await dirs.remove(dataDir);
      await dirs.remove(join(dataDir, "second-opinion"));
      expect(await readFile(join(fremd, "wichtig.txt"), "utf8")).toBe("bleibt");
      expect(meldungen).toHaveLength(3);
      expect(meldungen.every((meldung) => meldung.includes("second-opinion dir not removed"))).toBe(true);
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
