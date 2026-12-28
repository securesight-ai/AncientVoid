/**
 * EPIC-P110 T110.23: `scripts/dream/ssd-refresh.sh` überschreibt Dateien — hier steht, was es dabei nie tut:
 * Inhalt ändern, eine benutzte Datei anfassen, ein volles Dateisystem füllen, das Original einer schlechten
 * Kopie opfern.
 */
import { execFile } from "node:child_process";
import { chmod, link, mkdir, mkdtemp, open, readdir, readFile, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SKRIPT = fileURLToPath(new URL("../../../../../scripts/dream/ssd-refresh.sh", import.meta.url));
const INHALT = "gewichte\n".repeat(1000);
const ALT = new Date("2026-08-01T00:00:00Z");

const orden: string[] = [];
afterEach(async () => {
  for (const ordner of orden.splice(0)) await rm(ordner, { recursive: true, force: true });
});

async function lage(attrappen: Record<string, string> = {}) {
  const ordner = await mkdtemp(join(tmpdir(), "ssd-refresh-"));
  orden.push(ordner);
  const bin = join(ordner, "bin");
  const daten = join(ordner, "daten");
  await Promise.all([mkdir(bin), mkdir(daten)]);
  for (const [name, text] of Object.entries(attrappen)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${text}\n`);
    await chmod(join(bin, name), 0o755);
  }
  const datei = join(daten, "modell.gguf");
  await writeFile(datei, INHALT);
  await utimes(datei, ALT, ALT);
  const laufen = (...args: string[]) =>
    new Promise<{ code: number; stdout: string; stderr: string }>((resolve) =>
      execFile("/bin/sh", [SKRIPT, ...args], { env: { PATH: `${bin}:/usr/bin:/bin` }, timeout: 20_000 }, (err, stdout, stderr) =>
        resolve({ code: err ? Number(err.code ?? 1) : 0, stdout, stderr }),
      ),
    );
  return { daten, datei, laufen };
}

describe.skipIf(process.platform !== "linux")("ssd-refresh (T110.23)", () => {
  it("schreibt die Datei neu: neuer Inode, gleicher Inhalt, gleiche Änderungszeit, keine Reste", async () => {
    const { daten, datei, laufen } = await lage();
    const vorher = await stat(datei);
    const lauf = await laufen(datei);
    expect(lauf).toMatchObject({ code: 0, stderr: "" });
    expect(lauf.stdout).toContain("neu geschrieben (9000 Bytes)");
    const nachher = await stat(datei);
    expect(nachher.ino).not.toBe(vorher.ino);
    expect(+nachher.mtime).toBe(+ALT);
    expect(await readFile(datei, "utf8")).toBe(INHALT);
    expect(await readdir(daten)).toEqual(["modell.gguf"]);
  });

  it("über einen Symlink (Hugging-Face-Ablage) wird das Ziel neu geschrieben, der Link bleibt", async () => {
    const { daten, datei, laufen } = await lage();
    const verweis = join(daten, "model.safetensors");
    await symlink(datei, verweis);
    const vorher = await stat(datei);
    expect((await laufen(verweis)).code).toBe(0);
    expect((await stat(verweis)).ino).toBe((await stat(datei)).ino);
    expect((await stat(datei)).ino).not.toBe(vorher.ino);
  });

  it("fasst eine offene Datei nicht an", async () => {
    const { datei, laufen } = await lage();
    const offen = await open(datei, "r");
    try {
      const vorher = await stat(datei);
      expect(await laufen(datei)).toMatchObject({ code: 3, stderr: expect.stringContaining("in Benutzung") });
      expect((await stat(datei)).ino).toBe(vorher.ino);
    } finally {
      await offen.close();
    }
  });

  it("fasst eine Datei mit zweitem hartem Verweis nicht an", async () => {
    const { daten, datei, laufen } = await lage();
    await link(datei, join(daten, "zweiter"));
    expect(await laufen(datei)).toMatchObject({ code: 3, stderr: expect.stringContaining("harte Verweise") });
  });

  it("ohne Platz für die Kopie passiert nichts", async () => {
    const { daten, datei, laufen } = await lage({ df: 'echo "Filesystem 1B Used Available Capacity Mounted"; echo "x 10000 9000 100 99% /"' });
    expect(await laufen(datei)).toMatchObject({ code: 3, stderr: expect.stringContaining("zu wenig freier Platz") });
    expect(await readdir(daten)).toEqual(["modell.gguf"]);
  });

  it("weicht die Kopie ab, bleibt das Original und die Arbeitsdatei verschwindet", async () => {
    // cp als Attrappe: schreibt etwas anderes ans Ziel (letztes Argument).
    const { daten, datei, laufen } = await lage({ cp: 'for ziel; do :; done; echo kaputt >"$ziel"' });
    const vorher = await stat(datei);
    expect(await laufen(datei)).toMatchObject({ code: 1, stderr: expect.stringContaining("Kopie weicht ab") });
    expect((await stat(datei)).ino).toBe(vorher.ino);
    expect(await readFile(datei, "utf8")).toBe(INHALT);
    expect(await readdir(daten)).toEqual(["modell.gguf"]);
  });

  it("ohne oder mit unbekanntem Argument endet es mit 2", async () => {
    const { daten, laufen } = await lage();
    expect((await laufen()).code).toBe(2);
    expect((await laufen(join(daten, "fehlt"))).code).toBe(2);
    expect((await laufen(daten)).code).toBe(2);
  });
});
