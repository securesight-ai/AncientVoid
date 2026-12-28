/**
 * EPIC-P110 T110.6 (ADR-0154 §2): die Soll-Datei — lesen, kanonisch schreiben, die Beilage im Vault-SSOT und
 * das Build-Skript. Die Fassung im Repo ist selbst kanonisch: ein Build ohne Änderung der Beilage schreibt sie
 * unverändert, sonst wäre `--check` nie grün.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { beilage, kanonischeDatenorte, liesDatenorte, packagedDatenorte, packagedSoll, schreibeDatenorte, sollAusDatenorte } from "../../../src/features/netz/infrastructure/datenorte.ts";

const DATEI = fileURLToPath(new URL("../../../src/features/netz/infrastructure/datenorte.yaml", import.meta.url));
const SKRIPT = fileURLToPath(new URL("../../../../../scripts/netz-datenorte-build.ts", import.meta.url));

/** Eine Beilage, wie sie im Vault-SSOT stünde: unsortiert, mit Kommentar, dazu Prosa außen herum. */
const SSOT = `# SSOT Netz

Einleitender Text.

\`\`\`datenorte
# Hosts in der Reihenfolge des Berichts
stand: "2026-12-28"
quelle: 20_systems/network/SSOT-Netz.md
hosts:
  - id: nas
    label: NAS
    warumd: 30_hosts/nas.md
  - id: omarchy
    label: omarchy
services:
  - host: omarchy
    name: Web
    pruefung:
      unit: web.service
  - host: nas
    name: DSM
    pruefung:
      port: 5000
    daten: /volume1
backups:
  - id: nas-nacht
    host: nas
    taktSec: 86400
    pfad: /volume1/backups
    verifizierung: Restore-Test
dataStores:
  - id: vault
    host: omarchy
    klasse: heiss
    pfad: /home/user/vault
    zugriff: Obsidian
    backup: nas-nacht
\`\`\`

Nachsatz.
`;

const orden: string[] = [];
afterEach(async () => {
  for (const ordner of orden.splice(0)) await rm(ordner, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const skript = (args: string[]): Promise<{ code: number; stdout: string; stderr: string }> =>
  new Promise((resolve) =>
    execFile(process.execPath, [SKRIPT, ...args], { timeout: 20_000 }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code ?? 1) : 0, stdout, stderr })),
  );

describe("Soll-Datei lesen und schreiben (EPIC-P110 T110.6)", () => {
  it("die Beilage im SSOT ist ihr einziger Block mit der Sprache datenorte", () => {
    expect(liesDatenorte(beilage(SSOT)).hosts.map((h) => h.id)).toEqual(["nas", "omarchy"]);
    expect(() => beilage("# nichts\n```yaml\nstand: x\n```\n")).toThrow("genau einen ```datenorte-Block — gefunden: 0");
    expect(() => beilage("```datenorte\nstand: x\n```\n```datenorte\nstand: y\n```\n")).toThrow("gefunden: 2");
  });

  it("eine falsche Form bricht laut mit Pfad und Grund", () => {
    expect(() => liesDatenorte("stand: 2026-12-28\nquelle: x\nhosts: []\n")).toThrow("datenorte.yaml: hosts: Too small: expected array to have >=1 items");
    expect(() => liesDatenorte("- keine\n- Datei\n")).toThrow("datenorte.yaml: Datei: Invalid input");
  });

  it("kanonisch: Listen nach Host und Kennung, Felder in der Folge des Vertrags, die Reihenfolge der Hosts bleibt", () => {
    const kanonisch = kanonischeDatenorte(liesDatenorte(beilage(SSOT)));
    expect(kanonisch.hosts.map((h) => h.id)).toEqual(["nas", "omarchy"]);
    expect(kanonisch.services.map((s) => `${s.host}/${s.name}`)).toEqual(["nas/DSM", "omarchy/Web"]);
    expect(Object.keys(kanonisch)).toEqual(["stand", "quelle", "hosts", "services", "backups", "dataStores"]);
    expect(Object.keys(kanonisch.dataStores[0]!)).toEqual(["id", "host", "klasse", "pfad", "zugriff", "backup"]);
    // Wahlfelder, die fehlen, fehlen auch in der Datei: kein `geraet: null`.
    expect(schreibeDatenorte(kanonisch)).not.toContain("geraet");
    expect(schreibeDatenorte(kanonisch)).not.toContain("warumd: null");
    // Was kanonisch ist, bleibt es: Lesen und Schreiben sind eine Abbildung auf sich selbst.
    expect(schreibeDatenorte(liesDatenorte(schreibeDatenorte(kanonisch)))).toBe(schreibeDatenorte(kanonisch));
  });

  it("die Fassung im Repo ist kanonisch, ein Seed mit den vier Hosts in der Ordnung des Berichts", () => {
    expect(schreibeDatenorte(packagedDatenorte())).toBe(readFileSync(DATEI, "utf8"));
    const soll = packagedSoll();
    expect(soll.hosts.map((h) => h.id)).toEqual(["omarchy", "hivemind", "evox2", "nas"]);
    expect(soll).toMatchObject({ stand: "2026-12-28", backups: [], dienste: [] });
    // Der Seed behauptet nicht, aus dem Vault-SSOT zu stammen.
    expect(packagedDatenorte().quelle).toContain("Seed");
  });

  it("die Soll-Liste ist der Auszug: Hosts, Backups mit Takt, Soll-Dienste mit ihrer Prüfung", () => {
    const soll = sollAusDatenorte(liesDatenorte(beilage(SSOT)));
    expect(soll).toEqual({
      stand: "2026-12-28",
      hosts: [
        { id: "nas", label: "NAS", warumd: "30_hosts/nas.md" },
        { id: "omarchy", label: "omarchy" },
      ],
      backups: [{ id: "nas-nacht", host: "nas", taktSec: 86400 }],
      dienste: [
        { host: "omarchy", name: "Web", beschreibung: "", pruefung: { unit: "web.service" } },
        { host: "nas", name: "DSM", beschreibung: "", pruefung: { port: 5000 } },
      ],
    });
  });
});

describe("Build-Skript netz-datenorte-build (EPIC-P110 T110.6)", () => {
  it("schreibt die kanonische Fassung; --check ist grün, solange die Beilage gleich bleibt", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "datenorte-build-"));
    orden.push(ordner);
    const ssot = join(ordner, "SSOT-Netz.md");
    const ziel = join(ordner, "datenorte.yaml");
    await writeFile(ssot, SSOT);
    expect(await skript(["--ssot", ssot, "--out", ziel])).toMatchObject({ code: 0, stderr: "" });
    expect(await readFile(ziel, "utf8")).toBe(schreibeDatenorte(liesDatenorte(beilage(SSOT))));
    expect(await skript(["--ssot", ssot, "--out", ziel, "--check"])).toMatchObject({ code: 0 });
  });

  it("--check endet mit 1 und schreibt nichts, wenn die Fassung im Repo von der Beilage abweicht — „Soll veraltet“", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "datenorte-build-"));
    orden.push(ordner);
    const ssot = join(ordner, "SSOT-Netz.md");
    const ziel = join(ordner, "datenorte.yaml");
    await writeFile(ssot, SSOT);
    await writeFile(ziel, "stand: \"2026-01-01\"\nquelle: alt\nhosts:\n  - id: nas\n    label: NAS\n");
    const ergebnis = await skript(["--ssot", ssot, "--out", ziel, "--check"]);
    expect(ergebnis).toMatchObject({ code: 1 });
    expect(ergebnis.stderr).toContain("veraltet");
    expect(await readFile(ziel, "utf8")).toContain("2026-01-01");
  });

  it("ohne Beilage oder mit falscher Form endet es mit 1 und nennt den Grund; ohne --ssot mit 2 und der Nutzung", async () => {
    const ordner = await mkdtemp(join(tmpdir(), "datenorte-build-"));
    orden.push(ordner);
    const ssot = join(ordner, "SSOT-Netz.md");
    await writeFile(ssot, "# nur Prosa\n");
    expect(await skript(["--ssot", ssot, "--out", join(ordner, "x.yaml")])).toMatchObject({ code: 1, stderr: expect.stringContaining("gefunden: 0") });
    await writeFile(ssot, "```datenorte\nstand: 2026-12-28\nquelle: x\nhosts: []\n```\n");
    expect(await skript(["--ssot", ssot, "--out", join(ordner, "x.yaml")])).toMatchObject({ code: 1, stderr: expect.stringContaining("hosts:") });
    expect(await skript([])).toMatchObject({ code: 2, stderr: expect.stringContaining("Nutzung:") });
  });
});
