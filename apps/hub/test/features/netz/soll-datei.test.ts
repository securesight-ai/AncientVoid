/** EPIC-P110 T110.6: die eigene Soll-Datei ersetzt die mitgelieferte — private Pfade bleiben aus dem Repo. */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { netzSollDatei } from "../../../src/composition/netz.ts";
import { liesDatenorte } from "../../../src/features/netz/infrastructure/datenorte.ts";

const PRUEFER = fileURLToPath(new URL("../../../../../scripts/netz-soll-pruefen.ts", import.meta.url));
const INSTALL = fileURLToPath(new URL("../../../../../apps/broker/install/install.sh", import.meta.url));

const pruefen = (datei: string) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) =>
    execFile(process.execPath, [PRUEFER, datei], { timeout: 20_000 }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code ?? 1) : 0, stdout, stderr })),
  );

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

describe("scripts/netz-soll-pruefen.ts — the check that sudo av-zugang-edit netz runs before a version takes the place", () => {
  it("takes what the hub reads, refuses what it could not, names the field and never the content", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "av-netz-pruefer-"));
    const gut = join(ordner, "gut.yaml");
    await writeFile(gut, "stand: '2026-12-28'\nquelle: test\nhosts: [{ id: h, label: H }]\nservices: []\nbackups: []\ndataStores: []\n");
    const ok = await pruefen(gut);
    expect(ok.code).toBe(0);
    expect(ok.stdout).toContain("gültig");
    const schlecht = join(ordner, "schlecht.yaml");
    await writeFile(schlecht, "stand: '2026-12-28'\nquelle: geheim-pfad\nhosts: [{ id: H, label: H }]\nservices: []\nbackups: []\ndataStores: []\n");
    const nein = await pruefen(schlecht);
    expect(nein.code).toBe(1);
    expect(nein.stderr).toContain("ungültig");
    expect(nein.stderr).toContain("hosts.0.id");
    // The reason names the field and the rule, not what the file said.
    expect(nein.stderr).not.toContain("geheim-pfad");
    expect((await pruefen(join(ordner, "fehlt.yaml"))).code).toBe(1);
    expect((await pruefen("")).code).not.toBe(0);
  });

  it("the skeleton install.sh writes when there is no file is a valid one: the hub would start with it", async () => {
    const skript = await readFile(INSTALL, "utf8");
    const block = /cat > "\$CONF\/netz-soll\.yaml" <<EOF\n([\s\S]*?)\nEOF/.exec(skript);
    expect(block).not.toBeNull();
    const text = block![1]!.replace("$(date +%Y-%m-%d)", "2026-12-28").replace("$slug", "kiste").replace("$label", "Kiste");
    const datei = liesDatenorte(text);
    expect(datei.hosts).toEqual([{ id: "kiste", label: "Kiste" }]);
    expect(datei.services).toEqual([]);
    expect(datei.backups).toEqual([]);
    expect(datei.dataStores).toEqual([]);
  });
});
