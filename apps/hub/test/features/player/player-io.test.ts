// Tier A (echter Spawn, kein Daemon). BUG-0438 (Issue #1595): `startProcess` gibt stderr des gestarteten
// Daemons nicht mehr weg — „cliamp is already running“ kommt beim Ende an, und zwar aus einer Datei, nicht
// aus einem Rohr zum Hub (BUG-0429: der Daemon überlebt den Hub), ohne eine Datei, die liegen bleibt.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defaultPlayerIo, type PlayerIo } from "../../../src/features/player/index.ts";

const dirs: string[] = [];

afterEach(async () => {
  delete process.env.TMPDIR;
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

/** Ein eigenes TMPDIR nur für diesen Fall — die Ablage von stderr muss danach nicht mehr da sein. */
async function eigenesTmp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-bug0438-io-"));
  dirs.push(dir);
  process.env.TMPDIR = dir;
  return dir;
}

function ende(io: PlayerIo, file: string, args: string[]): Promise<{ code: number | null; ausgabe: string }> {
  return new Promise((resolve) => io.startProcess(file, args, (code, ausgabe) => resolve({ code, ausgabe })));
}

describe("startProcess (BUG-0438)", () => {
  it("gibt die letzte Zeile von stderr beim Ende weiter — aus einer Datei, nicht aus einem Rohr, und ohne Rest", async () => {
    const tmp = await eigenesTmp();
    // Was fd 2 ist (Datei: true, Rohr oder /dev/null: false), schreibt das Kind selbst in seine Meldung;
    // der Sturm davor ist größer als der Rest (4 KB), den der Hub vom Ende liest.
    const skript = "const fs = require('node:fs'); fs.writeSync(2, 'x'.repeat(10_000) + '\\n'); fs.writeSync(2, 'fd2 ist Datei: ' + fs.fstatSync(2).isFile() + '\\n'); process.exit(1);";
    const { code, ausgabe } = await ende(defaultPlayerIo(), process.execPath, ["-e", skript]);
    expect(code).toBe(1);
    expect(Buffer.byteLength(ausgabe)).toBeLessThanOrEqual(4096);
    expect(ausgabe.trimEnd().endsWith("fd2 ist Datei: true")).toBe(true);
    expect(await readdir(tmp)).toEqual([]);
  });

  it("ein nicht startbares Programm meldet keinen Ende-Code und keine Meldung", async () => {
    const { code, ausgabe } = await ende(defaultPlayerIo(), "/nirgends/kein-cliamp", ["--daemon"]);
    expect(code).toBeNull();
    expect(ausgabe).toBe("");
  });
});
