/**
 * EPIC-P110 T110.3 (ADR-0173): Speicher der Abzüge hinter dem `NetzStore` — Tabellen in der Hub-Datenbank.
 * Ein Eintrag ist eine Transaktion: Abzug, Dienste, Sockets und Stempel eines Hosts stehen zusammen oder gar nicht.
 */
import type { NetzDienstArt, NetzDienstStatus } from "@ancientvoid/contracts";
import { NETZ_LESE, type LeseMessung } from "../domain/leserate.ts";
import { meldungen } from "../domain/abzug.ts";
import type { Abzug, NetzDienstStand, RaidFehler, Socket, StempelZeile } from "../domain/abzug.ts";
import type { NetzStore } from "../application/ports.ts";
import { container, dateien, einheiten, fehlkonfig, fstabMounts, journalBytes, mounts, raid, sockets, stempel } from "./abzug.ts";
import { dienststaende } from "../domain/dienste.ts";

interface NetzStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — die Composition hinterlegt `HubDatabase` dahinter. */
export interface NetzDb {
  prepare(sql: string): NetzStatement;
  exec(sql: string): unknown;
}

/** Kürzeste Spanne, über die ein CPU-Anteil rechnet; darunter wäre das Rauschen eines Abzugs größer als der Wert. */
const CPU_MIN_SPANNE_MS = 10_000;

/** Eine Zeile `netz_dienst`: der Stand dazu, ohne die zwei Hilfsfelder der Rechenzeit. */
interface DienstZeile {
  id: string;
  art: NetzDienstArt;
  name: string;
  status: NetzDienstStatus;
  seit_ms: number | null;
  ram_bytes: number | null;
  cpu_percent: number | null;
  exit_code: number | null;
  beendet_ms: number | null;
  cpu_ns: number | null;
  cpu_ts: number | null;
}

interface SocketZeile {
  protokoll: "tcp" | "udp";
  adresse: string;
  port: number;
  welt: number;
  prozess: string | null;
  pid: number | null;
}

const alsDienst = (row: unknown): NetzDienstStand => {
  const r = row as DienstZeile;
  return { id: r.id, art: r.art, name: r.name, status: r.status, seitMs: r.seit_ms, ramBytes: r.ram_bytes, cpuPercent: r.cpu_percent, exitCode: r.exit_code, beendetMs: r.beendet_ms };
};

const alsSocket = (row: unknown): Socket => {
  const r = row as SocketZeile;
  return { protokoll: r.protokoll, adresse: r.adresse, port: r.port, welt: r.welt === 1, prozess: r.prozess, pid: r.pid };
};

const alsRaidFehler = (row: unknown): RaidFehler => {
  const r = row as { name: string; ebene: string | null; aktive: number | null; mitglieder: number | null; seit_ms: number };
  return { name: r.name, ebene: r.ebene, aktive: r.aktive, mitglieder: r.mitglieder, defekt: true, seitMs: r.seit_ms };
};

const alsStempel = (row: unknown): StempelZeile => {
  const r = row as { kennung: string; zeit_ms: number | null; bytes: number | null; inhalt: string | null; fehler: string | null };
  return { kennung: r.kennung, zeitMs: r.zeit_ms, bytes: r.bytes, inhalt: r.inhalt, fehler: r.fehler };
};

/** Der Abzug als JSON: die Abschnitte werden Liste, draus wird beim Lesen wieder die Map. */
const abzugAlsText = (abzug: Abzug): string => JSON.stringify({ ...abzug, abschnitte: [...abzug.abschnitte] });

const abzugAusText = (text: string): Abzug => {
  const roh = JSON.parse(text) as Omit<Abzug, "abschnitte"> & { abschnitte: [string, { zeilen: string[]; meldungen: string[] }][] };
  return { ...roh, abschnitte: new Map(roh.abschnitte) };
};

/** CPU-Anteil seit dem letzten Abzug: Unterschied der Rechenzeit gegen die verstrichene Wanduhr des Hubs. */
function cpuAnteil(alt: DienstZeile | undefined, cpuNs: number | null, ts: number): number | null {
  if (!alt || alt.cpu_ns === null || alt.cpu_ts === null || cpuNs === null || cpuNs < alt.cpu_ns || ts - alt.cpu_ts < CPU_MIN_SPANNE_MS) return null;
  // Eine Nachkommastelle: genauer ist die Schätzung aus zwei Abzügen nicht, und 5 % bleiben 5.
  return Math.round(((cpuNs - alt.cpu_ns) / ((ts - alt.cpu_ts) * 1e6)) * 1000) / 10;
}

export function createSqliteNetzStore(db: NetzDb): NetzStore {
  const kenneHost = db.prepare("INSERT OR IGNORE INTO netz_host (host, erst) VALUES (?, ?)");
  const standLesen = db.prepare("SELECT ts, interval_sec, abzug FROM netz_abzug WHERE host = ? AND modus = 'abzug'");
  const abzugSchreiben = db.prepare("INSERT OR REPLACE INTO netz_abzug (host, modus, ts, interval_sec, abzug) VALUES (?, ?, ?, ?, ?)");
  const ausfallLesen = db.prepare("SELECT ts, fehler FROM netz_ausfall WHERE host = ?");
  const ausfallSchreiben = db.prepare("INSERT OR REPLACE INTO netz_ausfall (host, ts, fehler) VALUES (?, ?, ?)");
  const ausfallLoeschen = db.prepare("DELETE FROM netz_ausfall WHERE host = ?");
  const diensteLesen = db.prepare("SELECT * FROM netz_dienst WHERE host = ? ORDER BY id");
  const dienstSchreiben = db.prepare(
    "INSERT OR REPLACE INTO netz_dienst (host, id, art, name, status, seit_ms, ram_bytes, cpu_percent, exit_code, beendet_ms, cpu_ns, cpu_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const dienstLoeschen = db.prepare("DELETE FROM netz_dienst WHERE host = ? AND id = ?");
  const socketLesen = db.prepare("SELECT protokoll, adresse, port, welt, prozess, pid FROM netz_socket WHERE host = ? ORDER BY port, protokoll, adresse");
  const socketsLoeschen = db.prepare("DELETE FROM netz_socket WHERE host = ?");
  const socketSchreiben = db.prepare("INSERT OR REPLACE INTO netz_socket (host, protokoll, adresse, port, welt, prozess, pid) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const stempelLesen = db.prepare("SELECT kennung, zeit_ms, bytes, inhalt, fehler FROM netz_stempel WHERE host = ? ORDER BY kennung");
  const stempelLoeschen = db.prepare("DELETE FROM netz_stempel WHERE host = ?");
  const stempelSchreiben = db.prepare("INSERT OR REPLACE INTO netz_stempel (host, kennung, zeit_ms, bytes, inhalt, fehler) VALUES (?, ?, ?, ?, ?, ?)");
  // Der Anfang eines RAID-Fehlers bleibt stehen; die Angaben des Arrays folgen dem letzten Abzug.
  const raidFehlerSchreiben = db.prepare(
    "INSERT INTO netz_raid_fehler (host, name, ebene, aktive, mitglieder, seit_ms) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(host, name) DO UPDATE SET ebene = excluded.ebene, aktive = excluded.aktive, mitglieder = excluded.mitglieder",
  );
  const raidFehlerLesen = db.prepare("SELECT name, ebene, aktive, mitglieder, seit_ms FROM netz_raid_fehler WHERE host = ? ORDER BY name");
  const raidFehlerAlleLoeschen = db.prepare("DELETE FROM netz_raid_fehler WHERE host = ?");
  const hostsLesen = db.prepare("SELECT host FROM netz_host ORDER BY erst, host");
  const sollFehltLesen = db.prepare("SELECT seit_ms FROM netz_soll_abweichung WHERE host = ? AND dienst = ?");
  const sollFehltSchreiben = db.prepare("INSERT OR REPLACE INTO netz_soll_abweichung (host, dienst, seit_ms) VALUES (?, ?, ?)");
  const sollLaeuft = db.prepare("DELETE FROM netz_soll_abweichung WHERE host = ? AND dienst = ?");

  const nachtLesen = db.prepare("SELECT ts, abzug FROM netz_abzug WHERE host = ? AND modus = 'nacht' AND ts >= ?");
  const leserateSchreiben = db.prepare("INSERT OR REPLACE INTO netz_leserate (host, pfad, ts, mtime_ms, bytes, mount, bytes_pro_sek) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const leserateVergessen = db.prepare("DELETE FROM netz_leserate WHERE host = ? AND ts < ?");
  const leserateLesen = db.prepare("SELECT pfad, ts, mtime_ms AS mtimeMs, bytes, mount, bytes_pro_sek AS bytesProSek FROM netz_leserate WHERE host = ? ORDER BY ts, pfad");

  return {
    leseratenEintragen(host, ts, raten) {
      db.exec("BEGIN");
      try {
        for (const r of raten) if (r.bytesProSek !== null) leserateSchreiben.run(host, r.pfad, ts, r.mtimeMs, r.bytes, r.mount, r.bytesProSek);
        leserateVergessen.run(host, ts - NETZ_LESE.verlaufMs);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    leseraten: (host) => leserateLesen.all(host) as LeseMessung[],
    nachtlauf(host, seitMs) {
      const row = nachtLesen.get(host, seitMs) as { ts: number; abzug: string } | undefined;
      if (!row) return null;
      const abzug = abzugAusText(row.abzug);
      return {
        ts: row.ts,
        tmp: dateien(abzug, "dateien/tmp"),
        bak: dateien(abzug, "dateien/bak"),
        logs: dateien(abzug, "logs/dateien"),
        journalBytes: journalBytes(abzug),
        fstab: fstabMounts(abzug),
        mounts: mounts(abzug),
        fehlkonfig: fehlkonfig(abzug),
        meldungen: [...meldungen(abzug, "logs/"), ...meldungen(abzug, "dateien/")],
      };
    },
    stand(host) {
      const row = standLesen.get(host) as { ts: number; interval_sec: number; abzug: string } | undefined;
      if (!row) return null;
      return {
        abzug: abzugAusText(row.abzug),
        ts: row.ts,
        intervalSec: row.interval_sec,
        dienste: diensteLesen.all(host).map(alsDienst),
        sockets: socketLesen.all(host).map(alsSocket),
        raid: raidFehlerLesen.all(host).map(alsRaidFehler),
        stempel: stempelLesen.all(host).map(alsStempel),
      };
    },
    ausfall(host) {
      return (ausfallLesen.get(host) as { ts: number; fehler: string } | undefined) ?? null;
    },
    eintragen(host, ts, intervalSec, abzug) {
      const units = [...einheiten(abzug, "unit"), ...einheiten(abzug, "user-unit")];
      const rechenzeit = new Map(units.map((u) => [u.unit, u.cpuNs]));
      const vorher = new Map((diensteLesen.all(host) as DienstZeile[]).map((zeile) => [zeile.id, zeile]));
      const naechste = dienststaende(units, container(abzug), ts);
      const stempelZeilen = stempel(abzug);
      const socketZeilen = sockets(abzug);
      // Fehlt der Abschnitt, weiß der Hub nichts übers RAID — dann bleibt der letzte Stand; ein leeres heißt: keins.
      const ohneRedundanz = abzug.abschnitte.has("dateisystem/mdstat") ? raid(abzug).filter((a) => a.defekt === true) : null;
      db.exec("BEGIN");
      try {
        kenneHost.run(host, ts);
        abzugSchreiben.run(host, abzug.modus, ts, intervalSec, abzugAlsText(abzug));
        // Nur der laufende Abzug speist die Listen; die nächtlichen Reihen bleiben für sich stehen.
        if (abzug.modus === "abzug") {
          for (const dienst of naechste) {
            // Der Anfang des Zustands bleibt, solange der Zustand derselbe ist; sonst beginnt er mit diesem Abzug.
            const alt = vorher.get(dienst.id);
            const cpuNs = rechenzeit.get(dienst.id) ?? null;
            dienstSchreiben.run(
              host,
              dienst.id,
              dienst.art,
              dienst.name,
              dienst.status,
              alt?.status === dienst.status ? alt.seit_ms : dienst.seitMs,
              dienst.ramBytes,
              alt?.art === dienst.art ? cpuAnteil(alt, cpuNs, ts) : null,
              dienst.exitCode,
              dienst.beendetMs,
              cpuNs,
              cpuNs === null ? null : ts,
            );
          }
          for (const id of vorher.keys()) if (!naechste.some((d) => d.id === id)) dienstLoeschen.run(host, id);
          socketsLoeschen.run(host);
          for (const s of socketZeilen) socketSchreiben.run(host, s.protokoll, s.adresse, s.port, s.welt ? 1 : 0, s.prozess, s.pid);
          if (stempelZeilen.length > 0) {
            stempelLoeschen.run(host);
            for (const z of stempelZeilen) stempelSchreiben.run(host, z.kennung, z.zeitMs, z.bytes, z.inhalt, z.fehler);
          }
          if (ohneRedundanz) {
            for (const a of ohneRedundanz) raidFehlerSchreiben.run(host, a.name, a.ebene, a.aktive, a.mitglieder, ts);
            if (ohneRedundanz.length === 0) raidFehlerAlleLoeschen.run(host);
            else db.prepare(`DELETE FROM netz_raid_fehler WHERE host = ? AND name NOT IN (${ohneRedundanz.map(() => "?").join(", ")})`).run(host, ...ohneRedundanz.map((a) => a.name));
          }
        }
        ausfallLoeschen.run(host);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    ausfallEintragen(host, ts, fehler) {
      kenneHost.run(host, ts);
      ausfallSchreiben.run(host, ts, fehler);
    },
    hosts: () => (hostsLesen.all() as { host: string }[]).map((r) => r.host),
    sollFehltSeit: (host, dienst) => (sollFehltLesen.get(host, dienst) as { seit_ms: number } | undefined)?.seit_ms ?? null,
    sollFehltEintragen: (host, dienst, seitMs) => void sollFehltSchreiben.run(host, dienst, seitMs),
    sollLaeuftEintragen: (host, dienst) => void sollLaeuft.run(host, dienst),
  };
}
