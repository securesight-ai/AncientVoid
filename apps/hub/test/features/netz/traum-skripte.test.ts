/**
 * EPIC-P110 T110.11: die Skripte, die löschen. Hier steht vor allem, was sie liegen lassen.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, open, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const skript = (name: string) => fileURLToPath(new URL(`../../../../../scripts/dream/${name}`, import.meta.url));
const ALT = new Date("2026-08-01T00:00:00Z");

const orden: string[] = [];
afterEach(async () => {
  for (const ordner of orden.splice(0)) await rm(ordner, { recursive: true, force: true });
});
const neuerOrdner = async (): Promise<string> => {
  const ordner = await mkdtemp(join(tmpdir(), "traum-fix-"));
  orden.push(ordner);
  return ordner;
};
const lauf = (name: string, args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; ausgabe: string }>((resolve) =>
    execFile("/bin/sh", [skript(name), ...args], { env: { PATH: "/usr/bin:/bin", ...env }, timeout: 20_000 }, (err, stdout, stderr) =>
      resolve({ code: err ? Number(err.code ?? 1) : 0, ausgabe: `${stdout}${stderr}` }),
    ),
  );
const gibtEs = (pfad: string) => stat(pfad).then(() => true, () => false);
/** Alles im Ordner samt ihm selbst auf alt setzen, tiefste Einträge zuerst. */
const altern = async (...pfade: string[]) => {
  for (const pfad of pfade) await utimes(pfad, ALT, ALT);
};

describe.skipIf(process.platform !== "linux")("tmp-aufraeumen (Fix-Allowlist)", () => {
  const lage = async (name = "agent-1") => {
    const tmp = await neuerOrdner();
    const ordner = join(tmp, name);
    await mkdir(ordner);
    const datei = join(ordner, "rest");
    await writeFile(datei, "x");
    await altern(datei, ordner);
    return { tmp, ordner, datei, los: (ziel = ordner) => lauf("tmp-aufraeumen.sh", [ziel], { TRAUM_TMP: tmp }) };
  };

  it("löscht einen alten, unbenutzten Arbeitsordner und nennt vorher den Inhalt", async () => {
    const a = await lage();
    const r = await a.los();
    expect(r.code).toBe(0);
    expect(r.ausgabe).toContain(a.datei);
    expect(await gibtEs(a.ordner)).toBe(false);
  });

  it("lässt liegen: junge Datei darin, Git-Worktree darin, offene Datei, fremder Name, Unterordner, Verweis", async () => {
    const jung = await lage();
    await writeFile(join(jung.ordner, "neu"), "x");
    expect((await jung.los()).code).toBe(3);

    const git = await lage("x-wt");
    await writeFile(join(git.ordner, ".git"), "gitdir: /irgendwo");
    await altern(join(git.ordner, ".git"), git.ordner);
    expect((await git.los()).ausgabe).toContain("Git-Repo");

    const offen = await lage();
    const griff = await open(offen.datei, "r");
    try {
      expect((await offen.los()).ausgabe).toContain("in Benutzung");
    } finally {
      await griff.close();
    }

    const fremd = await lage("projekt");
    expect((await fremd.los()).code).toBe(3);
    expect((await jung.los(join(jung.ordner, "rest"))).code).toBe(3);
    expect((await jung.los("/etc")).code).toBe(3);
    const link = join(jung.tmp, "agent-link");
    await symlink(fremd.ordner, link);
    expect((await jung.los(link)).code).toBe(3);
    for (const p of [jung.ordner, git.ordner, offen.ordner, fremd.ordner]) expect(await gibtEs(p)).toBe(true);
  });
});

describe.skipIf(process.platform !== "linux")("alt-datei-loeschen", () => {
  const lage = async (name: string, inhalt = "alt") => {
    const ordner = await neuerOrdner();
    const datei = join(ordner, name);
    await writeFile(datei, inhalt);
    await altern(datei);
    return { datei, los: (bytes = inhalt.length, mtime = ALT.getTime() / 1000) => lauf("alt-datei-loeschen.sh", [datei, String(bytes), String(mtime)]) };
  };

  it("löscht genau die geprüfte Sicherungskopie", async () => {
    const a = await lage("conf.bak-20260801");
    expect((await a.los()).code).toBe(0);
    expect(await gibtEs(a.datei)).toBe(false);
  });

  it("lässt liegen: seit dem Prüflauf geändert, anderer Name, nicht leeres Archiv", async () => {
    const geaendert = await lage("conf.bak-1");
    expect((await geaendert.los(99)).code).toBe(3);
    const andere = await lage("wichtig.db");
    expect((await andere.los()).code).toBe(3);
    const archiv = await lage("voll.tar.gz", "x".repeat(2000));
    expect((await archiv.los()).code).toBe(3);
    for (const a of [geaendert, andere, archiv]) expect(await gibtEs(a.datei)).toBe(true);
  });
});
