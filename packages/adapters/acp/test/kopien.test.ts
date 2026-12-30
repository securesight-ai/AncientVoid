import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gespraechsKenner, gespraechsKopien, vergissGespraech } from "../src/kopien.ts";

/**
 * Plan Schritt 9 (Punkt 2, Teil 2): FreeHand und seinesgleichen halten eigene Gesprächskopien.
 * Der Adapter zeigt sie und vergisst auf Zuruf genau eine — der Kenner darf nie zum Pfad werden.
 */
describe("Gesprächskopien des Harness (ACP, Schritt 9)", () => {
  it("kennt nur die Kenner, die der Harness selbst benutzt", () => {
    expect(gespraechsKenner("20261229-144655-c79187")).toBe(true);
    expect(gespraechsKenner("..")).toBe(false);
    expect(gespraechsKenner("../../etc/passwd")).toBe(false);
    expect(gespraechsKenner("--all")).toBe(false);
    expect(gespraechsKenner("ordner/20261229-144655-c79187")).toBe(false);
  });

  it("listet die oberste Ebene des Kopienordners, sortiert", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "acp-kopien-"));
    try {
      await mkdir(join(ordner, "20261229-144655-c79187"));
      await mkdir(join(ordner, "20261228-100847-ce7477"));
      await mkdir(join(ordner, ".herkunft"));
      const kopien = await gespraechsKopien(ordner);
      expect(kopien.map((k) => k.native)).toEqual(["20261228-100847-ce7477", "20261229-144655-c79187"]);
      expect(kopien[1]?.datei).toBe(join(ordner, "20261229-144655-c79187"));
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  });

  it("listet nichts und wirft nicht, wenn der Ordner fehlt", async () => {
    expect(await gespraechsKopien(join(tmpdir(), "gibt-es-nicht-9c1f"))).toEqual([]);
  });

  it("ruft den Remove-Befehl mit genau einem Kenner und meldet den Fehlschlag", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "acp-remove-"));
    await mkdir(join(ordner, "20261229-144655-c79187"), { recursive: true });
    const gerufen: string[][] = [];
    const befehl = { ordner, removeArgv: ["freehand", "sessions", "rm", "-y"] };
    expect(await vergissGespraech(befehl, "20261229-144655-c79187", async (b, a) => { gerufen.push([b, ...a]); })).toBe(true);
    expect(gerufen).toEqual([["freehand", "sessions", "rm", "-y", "20261229-144655-c79187"]]);
    expect(await vergissGespraech(befehl, "--all", async () => { gerufen.push(["unerwuenscht"]); })).toBe(false);
    expect(gerufen).toHaveLength(1);
    expect(await vergissGespraech(befehl, "20261229-144655-c79187", async () => { throw new Error("unbekannte Sitzung"); })).toBe(false);
    await rm(ordner, { recursive: true, force: true });
  });

  it("löscht nichts, was nicht als voller Eintrag im Ordner liegt — FreeHand nimmt auch Teilkenner", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "acp-teilkenner-"));
    await mkdir(join(ordner, "20261229-144655-c79187"), { recursive: true });
    const gerufen: string[] = [];
    const befehl = { ordner, removeArgv: ["freehand", "sessions", "rm", "-y"] };
    expect(await vergissGespraech(befehl, "20261229", async (b, a) => { gerufen.push(a.at(-1) ?? ""); })).toBe(false);
    expect(await vergissGespraech(befehl, "c79187", async (b, a) => { gerufen.push(a.at(-1) ?? ""); })).toBe(false);
    expect(gerufen).toEqual([]);
    expect(await vergissGespraech(befehl, "20261229-144655-c79187", async (b, a) => { gerufen.push(a.at(-1) ?? ""); })).toBe(true);
    expect(gerufen).toEqual(["20261229-144655-c79187"]);
    await rm(ordner, { recursive: true, force: true });
  });
});
