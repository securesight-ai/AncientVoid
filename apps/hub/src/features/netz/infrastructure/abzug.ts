/**
 * EPIC-P110 T110.3 (ADR-0117 §7, ADR-0173): Auswertung des Abzugs aus `scripts/netz-probe.sh`. Das Skript
 * liegt auf dem Host — hinter `command=` bei Hosts ohne Hub, im Repo beim eigenen —; der Hub schickt nichts mit.
 * Hier wird nur gelesen, was in den Zeilen steht; bewertet wird in `domain/` und `application/`.
 */
import type {
  Abzug,
  ContainerZustand,
  DateiZeile,
  Fehlkonfig,
  InodeBelegung,
  LeseRate,
  RaidArray,
  Socket,
  StempelZeile,
  UnitArt,
  UnitZustand,
} from "../domain/abzug.ts";

const MARKE = "@@ ";
const MELDUNG = "! ";
const FELD = "|";

/** Die Fassung des Abzugs, die dieser Hub liest; eine andere weist er laut zurück. */
export const ABZUG_VERSION = 1;

/** Fehler beim Lesen eines Abzugs — die Meldung nennt den Grund und steht später im Bericht. */
class AbzugError extends Error {}

const zahl = (text: string | undefined): number | null => {
  if (text === undefined || !/^-?\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : null;
};

/** Die Sonde nennt Zeiten in Sekunden, der Hub rechnet in Millisekunden. */
const sekunden = (text: string | undefined): number | null => {
  const n = zahl(text);
  return n === null ? null : n * 1000;
};

const zeilen = (abzug: Abzug, abschnitt: string): readonly string[] => abzug.abschnitte.get(abschnitt)?.zeilen ?? [];

/**
 * Zerlegt den Abzug in seine Abschnitte. Ohne Kopf (`netz-probe`) oder mit einer anderen Fassung wirft
 * das Lesen: Was ein anderer Zwang (`command=`) liefert — etwa die Mess-Sonde von P81 — ist kein Abzug.
 */
export function liesAbzug(text: string): Abzug {
  const abschnitte = new Map<string, { zeilen: string[]; meldungen: string[] }>();
  let name: string | null = null;
  for (const zeile of text.split("\n")) {
    if (zeile.startsWith(MARKE)) {
      name = zeile.slice(MARKE.length).trim();
      if (!abschnitte.has(name)) abschnitte.set(name, { zeilen: [], meldungen: [] });
      continue;
    }
    if (name === null) continue;
    const abschnitt = abschnitte.get(name)!;
    if (zeile.startsWith(MELDUNG)) abschnitt.meldungen.push(zeile.slice(MELDUNG.length).trim());
    else if (zeile.length > 0) abschnitt.zeilen.push(zeile);
  }
  const kopf = abschnitte.get("netz-probe");
  if (!kopf) throw new AbzugError("Abzug ohne Kopf „netz-probe“ — auf dem Host liegt nicht die Netz-Sonde");
  const werte = new Map(kopf.zeilen.map((zeile) => zeile.split("=", 2) as [string, string]));
  const version = zahl(werte.get("version"));
  if (version !== ABZUG_VERSION) throw new AbzugError(`Abzug der Fassung ${werte.get("version") ?? "?"} — dieser Hub liest Fassung ${ABZUG_VERSION}`);
  const jetztSec = zahl(werte.get("jetzt"));
  return { version, modus: werte.get("modus") ?? "", jetztMs: jetztSec === null ? null : jetztSec * 1000, uptimeSec: zahl(werte.get("uptime")), abschnitte };
}

/** Systemds Uhrzeit „Tue 2026-12-22 06:00:43 UTC“ — die Sonde setzt UTC; „-“ oder eine andere Zone liest sie nicht. */
function systemdZeit(text: string): number | null {
  const m = /^(?:\w{3} )?(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/.exec(text);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}Z`);
  return Number.isNaN(ms) ? null : ms;
}

/** Dockers ISO-Zeit „2026-12-10T15:47:52.789826396Z“ (Nanosekunden abgeschnitten); das Nulldatum (Jahr 1) gilt als nicht genannt. */
function isoZeit(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?/.exec(text);
  if (!m || m[1] === "0001") return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) + Number(m[7] ?? 0);
}

/** Units eines Managements: `unit|active|beschreibung|aktiv|inaktiv|ramBytes|cpuNs`. */
export function einheiten(abzug: Abzug, art: UnitArt): UnitZustand[] {
  return zeilen(abzug, `dienste/${art}`).flatMap((zeile) => {
    const [unit = "", active = "", beschreibung = "", aktiv = "", inaktiv = "", ram = "", cpu = "", ...ueber] = zeile.split(FELD);
    if (!unit || ueber.length > 0) return [];
    return {
      art,
      unit,
      active,
      beschreibung: beschreibung === "-" ? unit : beschreibung,
      aktivSeitMs: systemdZeit(aktiv),
      inaktivSeitMs: systemdZeit(inaktiv),
      ramBytes: zahl(ram),
      cpuNs: zahl(cpu),
    };
  });
}

/** Container aus `docker inspect`: `id|name|zustand|erstellt|gestartet|beendet|exitCode`. */
export function container(abzug: Abzug): ContainerZustand[] {
  return zeilen(abzug, "dienste/container").flatMap((zeile) => {
    const [id = "", name = "", zustand = "", erstellt = "", gestartet = "", beendet = "", exit = "", ...ueber] = zeile.split(FELD);
    if (!id || !name || ueber.length > 0) return [];
    return { id, name: name.replace(/^\//, ""), zustand, erstelltMs: isoZeit(erstellt), gestartetMs: isoZeit(gestartet), beendetMs: isoZeit(beendet), exitCode: zahl(exit) };
  });
}

/** Lauschende Sockets aus `ss -ltnuHp`: `protokoll|adresse:port|prozess`. */
export function sockets(abzug: Abzug): Socket[] {
  return zeilen(abzug, "ports").flatMap((zeile) => {
    const [protokoll = "", ziel = "", prozess = "", ...ueber] = zeile.split(FELD);
    if ((protokoll !== "tcp" && protokoll !== "udp") || ueber.length > 0) return [];
    const m = /^(?:\[([^\]]+)\]|(.+)):(\d+)$/.exec(ziel);
    const adresse = (m?.[1] ?? m?.[2] ?? "").replace(/%.*$/, "").replace(/^\[|\]$/g, "");
    const port = m ? zahl(m[3]) : null;
    if (!adresse || port === null) return [];
    const p = /^users:\(\("([^"]+)",pid=(\d+),/.exec(prozess);
    return [{ protokoll, adresse, port, welt: adresse === "*" || adresse === "0.0.0.0" || adresse === "::", prozess: p?.[1] ?? null, pid: p ? zahl(p[2]) : null }];
  });
}

/** Stempel aus der Liste auf dem Host: je Kennung ein Abschnitt mit `zeit=` und dem Inhalt. */
export function stempel(abzug: Abzug): StempelZeile[] {
  return [...abzug.abschnitte].flatMap(([name, abschnitt]) => {
    if (!name.startsWith("stempel/") || name === "stempel/fehler") return [];
    const feld = (name: string): string | undefined => abschnitt.zeilen.find((zeile) => zeile.startsWith(`${name}=`))?.slice(name.length + 1);
    const inhalt = abschnitt.zeilen.filter((zeile) => !/^(zeit|groesse)=/.test(zeile)).join("\n");
    return {
      kennung: name.slice("stempel/".length),
      zeitMs: sekunden(feld("zeit")),
      bytes: zahl(feld("groesse")),
      inhalt: inhalt || null,
      fehler: abschnitt.meldungen[0] ?? null,
    };
  });
}

/** Dateilisten `bytes|mtime|pfad` — ein `|` im Pfad ist in der Sonde zum Leerzeichen geworden. */
export function dateien(abzug: Abzug, abschnitt: string): DateiZeile[] {
  return zeilen(abzug, abschnitt).flatMap((zeile) => {
    const [bytes = "", zeit = "", ...pfad] = zeile.split(FELD);
    if (pfad.length === 0) return [];
    return [{ pfad: pfad.join(FELD), bytes: zahl(bytes), zeitMs: sekunden(zeit) }];
  });
}

/** Lesegeschwindigkeiten `bytesProSek|bytes|mtime|atime|mount|optionen|pfad`; statt der Zahl „!“ mit dem Grund. */
export function leseraten(abzug: Abzug): LeseRate[] {
  return zeilen(abzug, "ssd/leserate").flatMap((zeile) => {
    const f = zeile.split(FELD);
    // Gescheitert steht der Grund an erster Stelle; Einhängepunkt und Optionen wurden dann nicht gelesen.
    if (f[0] === "!") {
      const [grund = "", bytes, mtime, atime, ...pfad] = f.slice(1);
      if (pfad.length === 0) return [];
      return [{ pfad: pfad.join(FELD), bytes: zahl(bytes), mtimeMs: sekunden(mtime), atimeMs: sekunden(atime), mount: null, mountOptionen: null, bytesProSek: null, fehler: grund || "nicht lesbar" }];
    }
    const [rate = "", bytes, mtime, atime, mount = "", optionen = "", ...pfad] = f;
    if (pfad.length === 0) return [];
    const eine: LeseRate = { pfad: pfad.join(FELD), bytes: zahl(bytes), mtimeMs: sekunden(mtime), atimeMs: sekunden(atime), mount: mount || null, mountOptionen: optionen || null, bytesProSek: zahl(rate), fehler: null };
    return [eine];
  });
}

/** `mount|prozent|benutzt|gesamt` aus `df -Pi`; ohne Inode-Zählung (btrfs) bleiben die Zahlen null. */
export function inodes(abzug: Abzug): InodeBelegung[] {
  return zeilen(abzug, "dateisystem/inode").flatMap((zeile) => {
    const [mount = "", prozent = "", benutzt = "", gesamt = "", ...ueber] = zeile.split(FELD);
    if (!mount || ueber.length > 0) return [];
    // Ein Dateisystem ohne Zählung (btrfs) meldet „-“ und Nullen: unbekannt, nicht 0 %.
    const prozentZahl = zahl(prozent);
    return [{ mount, prozent: prozentZahl, benutzt: prozentZahl === null ? null : zahl(benutzt), gesamt: prozentZahl === null ? null : zahl(gesamt) }];
  });
}

/**
 * `/proc/mdstat`: „md2 : active raid1 sdb1[1] sda1[0]“ und die folgende Zeile „… blocks [2/2] [UU]“.
 * Ein RAID 1 mit einer aktiven Platte hat keine Redundanz — das gilt als defekt (ADR-0154).
 */
export function raid(abzug: Abzug): RaidArray[] {
  const mdstat = abzug.abschnitte.get("dateisystem/mdstat")?.zeilen ?? [];
  const arrays: RaidArray[] = [];
  for (let i = 0; i < mdstat.length; i++) {
    const kopf = /^(\S+)\s*:\s+(?:inactive|active|auto-read-only)\s+(\S+)\b/.exec(mdstat[i]!);
    if (!kopf) continue;
    const geräte = [...mdstat[i]!.matchAll(/\S+\[\d+\]/g)].length;
    const belegung = /\[(\d+)\/(\d+)\]\s+\[([U_]+)\]/.exec(mdstat[i + 1] ?? "");
    const aktive = belegung ? zahl(belegung[2]) : null;
    // Ausgefallen: eine markierte Platte „(F)“, ein fehlendes „U“ — oder ein RAID 1 mit einer Platte.
    const defekt = belegung ? /\(F\)/.test(mdstat[i]!) || belegung[3]!.includes("_") || (kopf[2] === "raid1" && (aktive ?? 0) < 2) : null;
    arrays.push({ name: kopf[1]!, ebene: kopf[2]!, aktive, mitglieder: belegung ? zahl(belegung[1]) : geräte || null, defekt });
  }
  return arrays;
}

/** Größe des Journals in Bytes, wie `journalctl --disk-usage` sie nennt („1005.3M“); null = nicht lesbar. */
export function journalBytes(abzug: Abzug): number | null {
  const text = zeilen(abzug, "logs/journal").find((zeile) => zeile.startsWith("groesse="))?.slice(8);
  const m = /^([\d.]+)([KMG]?)B?$/.exec(text ?? "");
  if (!m) return null;
  return Math.round(Number(m[1]) * { "": 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3 }[m[2]!]!);
}

/** Einhängepunkte aus `/etc/fstab`, die beim Start stehen müssen: ohne Swap und ohne `noauto`. */
export function fstabMounts(abzug: Abzug): string[] {
  return zeilen(abzug, "dateisystem/fstab").flatMap((zeile) => {
    const [, ziel = "", typ = "", optionen = ""] = zeile.trim().split(/\s+/);
    if (!ziel.startsWith("/") || typ === "swap" || optionen.split(",").includes("noauto")) return [];
    // fstab maskiert Leerzeichen als \040.
    return [ziel.replaceAll("\\040", " ")];
  });
}

/** Eingehängt laut `findmnt -rn -o TARGET,SOURCE,FSTYPE`, das Leerzeichen als \x20 schreibt. */
export function mounts(abzug: Abzug): string[] {
  return zeilen(abzug, "dateisystem/mounts").flatMap((zeile) => {
    const ziel = zeile.split(" ")[0] ?? "";
    return ziel.startsWith("/") ? [ziel.replaceAll("\\x20", " ")] : [];
  });
}

/** `art|name|was fehlt` aus dem Abschnitt `fehlkonfig`. */
export function fehlkonfig(abzug: Abzug): Fehlkonfig[] {
  return zeilen(abzug, "fehlkonfig").flatMap((zeile) => {
    const [art = "", name = "", fehlt = "", ...ueber] = zeile.split(FELD);
    if ((art !== "unit" && art !== "timer" && art !== "cron") || !name || !fehlt || ueber.length > 0) return [];
    return [{ art, name, fehlt }];
  });
}
