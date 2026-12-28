/**
 * EPIC-P110 T110.3 (ADR-0173): Auswertung des Abzugs von `scripts/netz-probe.sh` — Fixtures nach der echten
 * Form, dazu die Sonde selbst: was ein `command=`-Schlüssel von ihr verlangen darf, und dass Skript und
 * Auswertung zusammenpassen (die Sonde läuft gestellt mit Attrappen und einmal gegen den echten Host).
 */
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ABZUG, LESERATE, NACHT } from "../../support/netz-abzug.ts";
import {
  ABZUG_VERSION,
  container,
  dateien,
  einheiten,
  inodes,
  journalBytes,
  leseraten,
  fehlkonfig,
  liesAbzug,
  raid,
  sockets,
  stempel,
} from "../../../src/features/netz/infrastructure/abzug.ts";

const SONDE = fileURLToPath(new URL("../../../../../scripts/netz-probe.sh", import.meta.url));
const T22 = Date.UTC(2026, 11, 22, 6, 0, 43);
const T28 = Date.UTC(2026, 11, 28, 10, 13, 53);
/** Ein Abzug aus Abschnitten allein — der Kopf kommt dazu. */
const ABSCHNITT = (text: string): string => `@@ netz-probe\nversion=1\nmodus=abzug\n${text}`;

describe("Abzug lesen (EPIC-P110 T110.3, ADR-0173)", () => {
  it("zerlegt den laufenden Abzug in Abschnitte; Kopf nennt Fassung, Reihe und die Uhr des Hosts", () => {
    const abzug = liesAbzug(ABZUG);
    expect(ABZUG_VERSION).toBe(1);
    expect(abzug).toMatchObject({ version: 1, modus: "abzug", jetztMs: 1798453883_000, uptimeSec: 534669 });
    expect([...abzug.abschnitte.keys()]).toEqual(["netz-probe", "dienste/unit", "dienste/user-unit", "dienste/container", "ports", "dateisystem/inode", "dateisystem/mdstat", "logs/journal"]);
    expect(abzug.abschnitte.get("logs/journal")?.zeilen).toEqual(["groesse=1005.3M"]);
  });

  it("was kein Abzug der Netz-Sonde ist, wirft beim Lesen — die Mess-Sonde von P81, oder eine andere Fassung", () => {
    expect(() => liesAbzug("@@ proc/stat\ncpu 1 2 3 4\n")).toThrow("Abzug ohne Kopf „netz-probe“");
    expect(() => liesAbzug("@@ netz-probe\nversion=2\n")).toThrow("Abzug der Fassung 2 — dieser Hub liest Fassung 1");
    expect(() => liesAbzug("Willkommen\n")).toThrow("Abzug ohne Kopf");
  });

  it("Meldungen („! …“) gehören in ihren Abschnitt; ein wiederholter Name führt die Zeilen fort", () => {
    const abzug = liesAbzug("@@ netz-probe\nversion=1\nmodus=abzug\n@@ dienste/unit\n! kein systemd\n@@ stempel/a\nzeit=5\n@@ stempel/a\nzweite\n");
    expect(abzug.abschnitte.get("dienste/unit")).toEqual({ zeilen: [], meldungen: ["kein systemd"] });
    expect(abzug.abschnitte.get("stempel/a")).toEqual({ zeilen: ["zeit=5", "zweite"], meldungen: [] });
  });
});

describe("Dienste und Ports", () => {
  const abzug = liesAbzug(ABZUG);

  it("Units: Zustand, seit wann, Speicher und Rechenzeit; „-“ und „[not set]“ sind nicht gemessen", () => {
    expect(einheiten(abzug, "unit")).toEqual([
      { art: "unit", unit: "web.service", active: "active", beschreibung: "Web   Server", aktivSeitMs: T22, inaktivSeitMs: Date.UTC(2026, 11, 22, 5), ramBytes: 1048576, cpuNs: 5_000_000_000 },
      { art: "unit", unit: "bad.service", active: "failed", beschreibung: "Kaputt", aktivSeitMs: null, inaktivSeitMs: T28, ramBytes: null, cpuNs: 5_784_000 },
    ]);
    expect(einheiten(abzug, "user-unit").map((u) => u.unit)).toEqual(["webhook.service"]);
    // Eine Zeile mit einem Feld zu viel ist kein Unit, sondern Schrott — sie fällt laut weg, nicht still mit.
    expect(einheiten(liesAbzug(ABSCHNITT("@@ dienste/unit\nx.service|active|X|-|-|-|1|2|ueber\n")), "unit")).toEqual([]);
    expect(einheiten(liesAbzug(ABSCHNITT("@@ dienste/unit\nx.service|active|-|-|-|-|-\n")), "unit")[0]?.beschreibung).toBe("x.service");
  });

  it("Container: Zustand, Ende und Exit-Code; das Nulldatum ist „läuft noch“, Nanosekunden zählen nicht", () => {
    // Nanosekunden sind abgeschnitten, das Nulldatum (Jahr 1) heißt: nicht beendet.
    expect(container(abzug)).toEqual([
      { id: "c0ffee00000000000001", name: "worker-11", zustand: "exited", erstelltMs: Date.UTC(2026, 11, 1, 16, 0, 52, 303), gestartetMs: Date.UTC(2026, 11, 1, 16, 0, 52, 473), beendetMs: Date.UTC(2026, 11, 10, 15, 47, 52, 789), exitCode: 0 },
      { id: "c0ffee00000000000002", name: "kaputt", zustand: "exited", erstelltMs: Date.UTC(2026, 11, 1, 16, 0, 51, 956), gestartetMs: Date.UTC(2026, 11, 1, 16, 0, 52, 127), beendetMs: Date.UTC(2026, 11, 10, 15, 47, 52, 684), exitCode: 3 },
      { id: "c0ffee00000000000003", name: "läuft", zustand: "running", erstelltMs: Date.UTC(2026, 11, 1, 15, 55, 25, 941), gestartetMs: Date.UTC(2026, 11, 2, 8), beendetMs: null, exitCode: 0 },
    ]);
  });

  it("Sockets: Adresse ohne Klammer und Zone, Welt-Interfaces erkannt, Prozess nur wo lesbar", () => {
    expect(sockets(abzug)).toEqual([
      { protokoll: "tcp", adresse: "0.0.0.0", port: 22, welt: true, prozess: "sshd", pid: 12 },
      { protokoll: "tcp", adresse: "::", port: 80, welt: true, prozess: null, pid: null },
      { protokoll: "udp", adresse: "127.0.0.1", port: 53, welt: false, prozess: null, pid: null },
      { protokoll: "tcp", adresse: "fe80::1", port: 443, welt: false, prozess: null, pid: null },
      { protokoll: "tcp", adresse: "100.100.100.42", port: 18799, welt: false, prozess: null, pid: null },
    ]);
    expect(sockets(liesAbzug(ABSCHNITT("@@ ports\nNetid State\nxyz|1.2.3.4:80|\ntcp|ohne-port|\n")))).toEqual([]);
  });
});

describe("Dateisysteme, RAID, Stempel, Dateien", () => {
  const nacht = liesAbzug(NACHT);

  it("Inodes: ein Dateisystem ohne Zählung (btrfs) bleibt unbekannt, keinesfalls 0 %", () => {
    expect(inodes(nacht)).toEqual([
      { mount: "/", prozent: null, benutzt: null, gesamt: null },
      { mount: "/boot", prozent: 12, benutzt: 5120, gesamt: 429496 },
    ]);
  });

  it("RAID 1 mit einer aktiven Platte ist ohne Redundanz; ein vollständiges ist es nicht; fehlt mdstat, gibt es keins", () => {
    expect(raid(nacht)).toEqual([{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true }]);
    expect(raid(liesAbzug(NACHT.replace("[2/1] [U_]", "[2/2] [UU]")))[0]?.defekt).toBe(false);
    const ohne = [...NACHT.split("\n").filter((zeile) => !/^md2|blocks super|bitmap:/.test(zeile))].join("\n");
    expect(raid(liesAbzug(ohne))).toEqual([]);
  });

  it("Stempel: Zeit, Größe und — bei kleinen Dateien — die erste Zeile je Kennung; eine fehlende Datei und eine ungültige Kennung sind Meldungen", () => {
    // In der Reihenfolge der Liste auf dem Host.
    expect(stempel(nacht)).toEqual([
      { kennung: "vault-snapshots/.last-content-hash", zeitMs: 1798440000_000, bytes: 41, inhalt: "3f9a1c…", fehler: null },
      { kennung: "brain-full-dump", zeitMs: 1798430000_000, bytes: 13207024737, inhalt: null, fehler: null },
      { kennung: "restic-nacht", zeitMs: null, bytes: null, inhalt: null, fehler: "Datei nicht vorhanden: /var/backups/.restic-ok" },
    ]);
    // Die Meldung einer ungültigen Kennung steht in ihrem eigenen Abschnitt und ist kein Stempel.
    expect(nacht.abschnitte.get("stempel/fehler")?.meldungen).toEqual(["ungültige Kennung: vault snapshots/last"]);
  });

  it("Dateilisten: bytes|mtime|pfad; was find nicht fand, ist eine Meldung im Abschnitt, keine Datei", () => {
    const bak = nacht.abschnitte.get("dateien/bak")!;
    expect(dateien(nacht, "dateien/bak")).toEqual([{ pfad: "/home/user/.hermes/config.yaml.bak-hooks", bytes: 4972, zeitMs: 1788209161_000 }]);
    expect(bak.meldungen).toEqual(["'/srv/gibt-es-nicht': No such file or directory", "15 Pfade ohne Leserecht"]);
  });

  it("Journal: „1005.3M“ sind Bytes; ohne Zahl null", () => {
    expect(journalBytes(liesAbzug(ABZUG))).toBe(Math.round(1005.3 * 1024 ** 2));
    expect(journalBytes(nacht)).toBeNull();
  });

  it("Leseraten (Read Disturb): Tempo, Zeiten, Einhängepunkt samt Optionen — oder der Grund, warum die Datei nicht las", () => {
    const abzug = liesAbzug(LESERATE);
    expect(leseraten(abzug)).toEqual([
      { pfad: "/mnt/modelle/deepseek-v4.1-flash-00001-of-00004.gguf", bytes: 11811160064, mtimeMs: 1798453883_000, atimeMs: 1798454065_000, mount: "/home", mountOptionen: "rw,noatime,compress=zstd:1,ssd", bytesProSek: 11417198222, fehler: null },
      { pfad: "/mnt/modelle/deepseek-v4.1-flash-00002-of-00004.gguf", bytes: 13207024737, mtimeMs: 1797000000_000, atimeMs: 1797000000_000, mount: "/home", mountOptionen: "rw,noatime,compress=zstd:1,ssd", bytesProSek: 2300000000, fehler: null },
      { pfad: "/mnt/modelle/geheim.gguf", bytes: 11811160064, mtimeMs: 1798453883_000, atimeMs: 1798453883_000, mount: null, mountOptionen: null, bytesProSek: null, fehler: "nicht lesbar" },
      { pfad: "/mnt/modelle/kaputt.safetensors", bytes: null, mtimeMs: null, atimeMs: null, mount: null, mountOptionen: null, bytesProSek: null, fehler: "dd: failed to read: Input/output error" },
    ]);
    expect(abzug.abschnitte.get("ssd/leserate")?.meldungen).toEqual(["'/home/user/.ollama/models': No such file or directory"]);
  });
});

describe("die Sonde selbst (ADR-0117 §7: command=, restrict, festes lesendes Kommando)", () => {
  it("nimmt keine Eingaben an und schreibt nichts: kein Argument, kein SSH_ORIGINAL_COMMAND, kein sudo, rm oder eval", async () => {
    const script = (await readFile(SONDE, "utf8")).replace(/^#.*$/gm, "");
    expect(script).not.toMatch(/\bsudo\b|\brm\b|\beval\b|\bexec\b|SSH_ORIGINAL_COMMAND|SSH_CLIENT/);
    // Was in einfachen Anführungen steht, sind awk-Programme: deren Vergleiche und Felder sind keine der Shell.
    const schale = script.replace(/'[^']*'/g, "''");
    // Umleitung nur ins Nichts und auf die Standardausgaben (>/dev/null, 2>&1, >&2) — nie in eine Datei.
    expect(schale.replace(/>(?:\/dev\/null|&[12])/g, "")).not.toMatch(/>/);
    // Positionsfelder gibt es nur innerhalb von Funktionen (ihre eigenen Argumente), nicht im Hauptprogramm.
    expect(schale.replace(/^[a-z_]+\(\) \{[\s\S]*?^\}/gm, "")).not.toMatch(/\$[0-9@#*]/);
    // Die Reihen sind eine geschlossene Menge.
    expect(script).toMatch(/case "\$NETZ_MODUS" in\n {2}abzug\|nacht\|leserate\) ;;/);
  });
});

/** Attrappen der Werkzeuge, die die Sonde liest: feste Ausgaben in der Form des echten Werkzeugs. */
const ATTRAPPEN: Record<string, string> = {
  systemctl: `#!/bin/sh
[ "$1" = "--user" ] && shift
case "$1" in
  list-units) echo "web.service loaded active running Web"; echo "bad.service loaded failed failed Kaputt" ;;
  show)
    shift
    for u in "$@"; do
      case "$u" in
        web.service) printf '%s\\n' "Id=web.service" "Names=web.service" "ActiveState=active" "Description=Web | Server" "ActiveEnterTimestamp=Tue 2026-12-22 06:00:43 UTC" "InactiveEnterTimestamp=" "MemoryCurrent=1048576" "CPUUsageNSec=5000000000" "" ;;
        bad.service) printf '%s\\n' "Id=bad.service" "ActiveState=failed" "Description=Kaputt" "ActiveEnterTimestamp=-" "InactiveEnterTimestamp=Mon 2026-12-28 10:13:53 UTC" "MemoryCurrent=[not set]" "CPUUsageNSec=5784000" "" ;;
      esac
    done ;;
  *) exit 1 ;;
esac`,
  ss: `#!/bin/sh
printf '%s\\n' "Netid State Recv-Q Send-Q Local Address:Port Peer Address:Port Process" \\
  "tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:((\\"sshd\\",pid=12,fd=3))" \\
  "tcp LISTEN 0 511 [::]:80 [::]:*" \\
  "udp UNCONN 0 0 127.0.0.1:53 0.0.0.0:*"`,
  docker: `#!/bin/sh
case "$1" in
  ps) echo c0ffee00000000000001; echo c0ffee00000000000002 ;;
  inspect) printf '%s\\n' "c0ffee00000000000001|/worker-11|exited|2026-12-01T16:00:52.303394524Z|2026-12-01T16:00:52.473101941Z|2026-12-10T15:47:52.789826396Z|0" "c0ffee00000000000002|/kaputt|running|2026-12-01T16:00:51.956038866Z|2026-12-01T16:00:52.127886115Z|0001-01-01T00:00:00Z|0" ;;
  *) exit 1 ;;
esac`,
  df: `#!/bin/sh
echo "Filesystem Inodes IUsed IFree IUse% Mounted on"
echo "/dev/mapper/omarchy-ein-sehr-langer-geraetename"
echo "              1000   512    488   51% /"
echo "/dev/sda2      2000    10   1990    1% /boot"`,
  journalctl: `#!/bin/sh
echo "Archived and active journals take up 4.0G in the file system."`,
  smartctl: `#!/bin/sh
echo "smartctl 7.4 2023-08-01 r5530Linux"
echo "Smartctl open device: /dev/sda failed: Permission denied" >&2
exit 2`,
  tailscale: `#!/bin/sh
[ "$1" = "funnel" ] && exit 0
echo 'https://host.tail0000.ts.net (tailnet only)'`,
  ufw: `#!/bin/sh
echo "ERROR: You need to be root to run this script" >&2
exit 1`,
  findmnt: `#!/bin/sh
echo "/boot /dev/sda2 ext4 rw,noatime"`,
  crontab: `#!/bin/sh
echo "no crontab for user" >&2
exit 1`,
};

const LINUX = process.platform === "linux";
const ROOT = LINUX && process.getuid?.() === 0;

describe.skipIf(!LINUX)("die Sonde gegen Attrappen (EPIC-P110 T110.3): Skript und Auswertung passen zusammen", () => {
  const orden: string[] = [];
  afterEach(async () => {
    for (const ordner of orden.splice(0)) {
      // Ein Verzeichnis ohne Leserecht (Absicht eines Tests) ist sonst auch beim Aufräumen unlesbar.
      await chmod(join(ordner, "home", "zu"), 0o700).catch(() => undefined);
      await rm(ordner, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  /** Eine Kopie der Sonde, deren Pfad die Attrappen voranstellt; die Werkzeuge selbst (find, stat, awk, sed) sind echt. */
  async function sonde(): Promise<{ skript: string; home: string; orte: Record<string, string> }> {
    const ordner = await mkdtemp(join(tmpdir(), "netz-sonde-"));
    orden.push(ordner);
    const bin = join(ordner, "bin");
    await mkdir(bin);
    for (const [name, text] of Object.entries(ATTRAPPEN)) {
      const datei = join(bin, name);
      await writeFile(datei, text);
      await chmod(datei, 0o755);
    }
    const skript = join(ordner, "netz-probe.sh");
    const sonde = await readFile(SONDE, "utf8");
    const text = sonde.replace("PATH=/usr/sbin:/usr/bin:/sbin:/bin", `PATH=${bin}:/usr/sbin:/usr/bin:/sbin:/bin`);
    expect(text).not.toBe(sonde);
    await writeFile(skript, text);
    const home = join(ordner, "home");
    await mkdir(home);
    return { skript, home, orte: { HOME: home } };
  }

  async function laufen(skript: string, env: Record<string, string>): Promise<{ stdout: string; stderr: string; code: number }> {
    return new Promise((resolve, reject) => {
      execFile("/bin/sh", [skript], { env: { PATH: "/usr/bin:/bin", ...env }, timeout: 10_000 }, (err, stdout, stderr) =>
        err && err.killed ? reject(err) : resolve({ stdout, stderr, code: err ? Number(err.code ?? 1) : 0 }),
      );
    });
  }

  it("der laufende Abzug: Units aus einem Aufruf, Container, nur lauschende Sockets, Inodes, RAID, Journal", async () => {
    const { skript, home, orte } = await sonde();
    const { stdout, stderr, code } = await laufen(skript, { ...orte, NETZ_SUCHE: home, NETZ_LOG: home, NETZ_MODELLE: home });
    expect({ stderr, code }).toEqual({ stderr: "", code: 0 });
    const abzug = liesAbzug(stdout);
    expect(abzug.modus).toBe("abzug");
    // System und Benutzer lesen dieselben Attrappen — bis auf die Art.
    const { art: _system, ...system } = einheiten(abzug, "unit")[0]!;
    const { art: _benutzer, ...benutzer } = einheiten(abzug, "user-unit")[0]!;
    expect(system).toEqual(benutzer);
    expect(einheiten(abzug, "unit")).toEqual([
      expect.objectContaining({ unit: "web.service", active: "active", beschreibung: "Web   Server", aktivSeitMs: T22, inaktivSeitMs: null, ramBytes: 1048576, cpuNs: 5_000_000_000 }),
      expect.objectContaining({ unit: "bad.service", active: "failed", beschreibung: "Kaputt", aktivSeitMs: null, inaktivSeitMs: T28, ramBytes: null, cpuNs: 5_784_000 }),
    ]);
    expect(container(abzug).map((c) => [c.name, c.zustand, c.exitCode])).toEqual([
      ["worker-11", "exited", 0],
      ["kaputt", "running", 0],
    ]);
    // In der Reihenfolge der Sonde, wie `ss` sie nannte.
    expect(sockets(abzug)).toEqual([
      { protokoll: "tcp", adresse: "0.0.0.0", port: 22, welt: true, prozess: "sshd", pid: 12 },
      { protokoll: "tcp", adresse: "::", port: 80, welt: true, prozess: null, pid: null },
      { protokoll: "udp", adresse: "127.0.0.1", port: 53, welt: false, prozess: null, pid: null },
    ]);
    // Der lange Gerätename steht in einer Zeile allein — die Zahlen gehören trotzdem zu „/“.
    expect(inodes(abzug)).toEqual([
      { mount: "/", prozent: 51, benutzt: 512, gesamt: 1000 },
      { mount: "/boot", prozent: 1, benutzt: 10, gesamt: 2000 },
    ]);
    expect(journalBytes(abzug)).toBe(4 * 1024 ** 3);
    expect([...abzug.abschnitte].flatMap(([, a]) => a.meldungen)).toEqual([]);
    expect(abzug.abschnitte.has("ssd/datei")).toBe(false);
  });

  it("die nächtliche Reihe: Stempel, Dateilisten mit Größe und Zeit, und jede Quelle, die nicht las, als Meldung", async () => {
    const { skript, home, orte } = await sonde();
    const modelle = join(home, "modelle");
    const zu = join(home, "zu");
    await Promise.all([mkdir(modelle), mkdir(join(home, "srv")), mkdir(zu)]);
    const bak = join(home, "srv", "alt.bak-20261001");
    await writeFile(bak, "x");
    const alt = new Date("2026-08-01T00:00:00Z");
    await utimes(bak, alt, alt);
    await writeFile(join(home, "stempel-ok"), "ok 2026-12-27\n");
    await writeFile(join(home, "dump"), "x".repeat(5000));
    await writeFile(join(home, "stempel"), `vault-hash ${join(home, "fehlt")}\nrestic ${join(home, "stempel-ok")}\ndump ${join(home, "dump")}\n`);
    await writeFile(join(zu, "datei"), "x");
    await chmod(zu, 0o000);

    const { stdout, stderr } = await laufen(skript, { ...orte, NETZ_MODUS: "nacht", NETZ_SUCHE: home, NETZ_LOG: home, NETZ_MODELLE: `${modelle} ${join(home, "gibt-es-nicht")}`, NETZ_STEMPEL: join(home, "stempel") });
    expect(stderr).toBe("");
    const abzug = liesAbzug(stdout);
    expect(abzug.modus).toBe("nacht");
    // In der Reihenfolge der Liste; eine Datei ab 1 KB ist ein Archiv: Zeit und Größe, aber kein Inhalt — der wäre Binär.
    expect(stempel(abzug)).toEqual([
      { kennung: "vault-hash", zeitMs: null, bytes: null, inhalt: null, fehler: `Datei nicht vorhanden: ${join(home, "fehlt")}` },
      { kennung: "restic", zeitMs: expect.any(Number), bytes: 14, inhalt: "ok 2026-12-27", fehler: null },
      { kennung: "dump", zeitMs: expect.any(Number), bytes: 5000, inhalt: null, fehler: null },
    ]);
    expect(stempel(abzug)[1]?.zeitMs).toBeGreaterThan(1_700_000_000_000);
    const liste = abzug.abschnitte.get("dateien/bak")!;
    expect(dateien(abzug, "dateien/bak")).toEqual([{ pfad: bak, bytes: 1, zeitMs: +alt }]);
    // Das Verzeichnis ohne Leserecht: eine Meldung, keine Datei — außer, wer liest, ist selbst root.
    expect(liste.meldungen).toEqual(ROOT ? [] : ["1 Pfade ohne Leserecht"]);
    expect(abzug.abschnitte.get("ssd/datei")?.meldungen).toEqual([`'${join(home, "gibt-es-nicht")}': No such file or directory`]);
    expect(Object.fromEntries(abzug.abschnitte)).toMatchObject({
      "netz/ufw": { meldungen: ["ERROR: You need to be root to run this script"] },
      "cron/user": { meldungen: ["no crontab for user"] },
      "dateisystem/mounts": { zeilen: ["/boot /dev/sda2 ext4 rw,noatime"] },
      "netz/tailscale": { zeilen: ["https://host.tail0000.ts.net (tailnet only)"] },
    });
    // Welche Geräte der Host hat, ist sein Ding — jedes SMART liest hier mit derselben Meldung des Attrappen-smartctl.
    for (const [name, abschnitt] of abzug.abschnitte) {
      if (name.startsWith("smart/")) expect(abschnitt).toEqual({ zeilen: [], meldungen: ["Smartctl open device: /dev/sda failed: Permission denied"] });
    }
  });

  it("die Messreihe findet Gewichte ohne Endung unter blobs/ und liest sie direkt von der Platte (Read Disturb)", async () => {
    const { skript, home, orte } = await sonde();
    const blobs = join(home, "hub", "models--x", "blobs");
    const snapshot = join(home, "hub", "models--x", "snapshots", "a");
    await Promise.all([mkdir(blobs, { recursive: true }), mkdir(snapshot, { recursive: true })]);
    // Löchrige Datei: 11 GiB groß, ohne Platz auf der Platte.
    const gewichte = join(blobs, "0f3a9c");
    await writeFile(gewichte, "");
    await truncate(gewichte, 11 * 1024 ** 3);
    await symlink(gewichte, join(snapshot, "model.safetensors"));
    // dd als Attrappe: je Stichprobe 64 MiB in 0,5 s; sie notiert den Versatz, ab dem sie lesen soll.
    const dd = join(skript, "..", "bin", "dd");
    await writeFile(dd, `#!/bin/sh\necho "$4" >>"$HOME/versatz"\necho "67108864 bytes (67 MB, 64 MiB) copied, 0.5 s, 134 MB/s" >&2\n`);
    await chmod(dd, 0o755);
    const { stdout, stderr } = await laufen(skript, { ...orte, NETZ_MODUS: "leserate", NETZ_MODELLE: join(home, "hub") });
    expect(stderr).toBe("");
    expect(leseraten(liesAbzug(stdout))).toEqual([expect.objectContaining({ pfad: gewichte, bytes: 11 * 1024 ** 3, bytesProSek: 134217728, fehler: null })]);
    // Vier Stichproben über die Datei verteilt, nicht nur ihr Anfang.
    expect((await readFile(join(home, "versatz"), "utf8")).split("\n").filter(Boolean)).toEqual(["skip=0", "skip=176", "skip=352", "skip=528"]);
  });

  it("fehlkonfig: eine Cron-Zeile ins Leere und eine Unit ohne ihre Datei — was nur gesperrt ist, zählt nicht", async () => {
    const { skript, home, orte } = await sonde();
    const bin = join(skript, "..", "bin");
    await writeFile(join(bin, "crontab"), `#!/bin/sh\nprintf '%s\\n' "# x" "MAILTO=a" "0 3 * * * ${home}/gibt-es-nicht --x" "@reboot /bin/sh"\n`);
    await writeFile(
      join(bin, "systemctl"),
      `#!/bin/sh
[ "$1" = "--user" ] && exit 1
case "$1" in
  list-unit-files) echo "a.service enabled"; echo "b.timer enabled" ;;
  show) case "$2$4" in
      a.serviceExecStart) echo "{ path=${home}/fort ; argv[]=x ; ignore_errors=no ; }" ;;
      b.timerUnit) echo "b.service" ;;
      b.serviceLoadState) echo "not-found" ;;
    esac ;;
  list-units) ;;
esac
`,
    );
    const { stdout, stderr } = await laufen(skript, { ...orte, NETZ_MODUS: "nacht", NETZ_SUCHE: home, NETZ_LOG: home, NETZ_MODELLE: home });
    expect(stderr).toBe("");
    expect(fehlkonfig(liesAbzug(stdout))).toEqual([
      { art: "unit", name: "a.service", fehlt: `${home}/fort` },
      { art: "timer", name: "b.timer", fehlt: "b.service" },
      { art: "cron", name: `0 3 * * * ${home}/gibt-es-nicht --x`, fehlt: `${home}/gibt-es-nicht` },
    ]);
  });

  it("eine unbekannte Reihe endet mit Exit 2 und einer Meldung — auf stderr, nicht als Abzug", async () => {
    const { skript, orte } = await sonde();
    expect(await laufen(skript, { ...orte, NETZ_MODUS: "alles" })).toEqual({ stdout: "", stderr: "! unbekannte Reihe\n", code: 2 });
  });
});

describe.skipIf(!LINUX)("die Sonde gegen den echten Host", () => {
  it("liefert ohne Eingabe den laufenden Abzug in der Fassung, die der Hub liest — jede Zeile findet ihren Platz", async () => {
    const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) =>
      execFile("/bin/sh", [SONDE], { env: { PATH: "/usr/bin:/bin", HOME: process.env["HOME"] }, timeout: 10_000 }, (err, stdout, stderr) =>
        err ? reject(new Error(`${err.message}\n${stderr}`)) : resolve({ stdout, stderr }),
      ),
    );
    expect(stderr).toBe("");
    const abzug = liesAbzug(stdout);
    expect(abzug.modus).toBe("abzug");
    expect(abzug.abschnitte.has("dienste/unit")).toBe(true);
    for (const art of ["unit", "user-unit"] as const) {
      expect(einheiten(abzug, art)).toHaveLength(abzug.abschnitte.get(`dienste/${art}`)?.zeilen.length ?? 0);
    }
    expect(container(abzug)).toHaveLength(abzug.abschnitte.get("dienste/container")?.zeilen.length ?? 0);
    expect(sockets(abzug)).toHaveLength(abzug.abschnitte.get("ports")?.zeilen.length ?? 0);
  });
});
