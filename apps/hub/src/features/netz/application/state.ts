import { NETZ_GRENZEN, type NetzAlarm, type NetzDienst, type NetzSSDDatei, type NetzStateHost, type NetzStateReport } from "@ancientvoid/contracts";
import { ampel, backupAlarm, NETZ_SCHWELLEN, schwellenAlarm } from "../domain/alarme.ts";
import type { Punkt } from "../domain/reihe.ts";
import type { NetzFenster, NetzMesswertPort, NetzSoll, NetzStempelPort } from "./ports.ts";

// EPIC-P110: Dienste- und SSD-Sammler sind Infrastructure, aber state.ts braucht ihre Typen.
// Wir definieren sie hier strukturell, um die Schichtgrenze nicht zu verletzen.
interface DiensteSammler {
  dienste(host: string): Promise<readonly unknown[]> | readonly unknown[];
  sammleSync?(host: string): readonly unknown[];
}
interface SsdSammler {
  ssdDateien(host: string): Promise<readonly unknown[]> | readonly unknown[];
  sammleSync?(host: string): readonly unknown[];
}

/**
 * Wie lange ein berechneter Bericht gilt (Ruhe, ADR-0154): Auswerten liest Verläufe, ein Pollen
 * der Oberfläche soll das nicht je Abruf zahlen. `generatedAt` nennt den Stand.
 */
export const NETZ_BERICHT_TAKT_MS = 30_000;

export interface NetzReaderDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; dann bleibt `lastOk` unbekannt und ohne Alarm, und der Bericht nennt die Quelle. */
  stempel: NetzStempelPort | null;
  /** Sammler für Dienste (optional). */
  dienste?: DiensteSammler | undefined;
  /** Sammler für SSD-Dateien (optional). */
  ssd?: SsdSammler | undefined;
  soll: NetzSoll;
  now(): Date;
}

export interface NetzReader {
  /** Der Bericht; innerhalb des Takts der zuletzt berechnete. */
  report(): NetzStateReport;
}

/** Wie hostmetrics eine Quelle ohne Durchgang nennt — hier: ein Host des Solls ohne Messwert. */
const NOCH_KEIN_MESSWERT = "noch kein Messwert";

const abgeschnitten = (anzahl: number, grenze: number): number => Math.max(0, anzahl - grenze);

/** Fehlende Quelle, wenn keine Stempel-Quelle gebunden ist. */
const KEINE_STEMPEL_QUELLE = "stempel";

/**
 * EPIC-P110 (ADR-0154): das Read-Model des Netz-Zustands. Die Hosts stehen in der Reihenfolge der
 * Soll-Liste; was nur gemessen wird, folgt sortiert. Bewertet werden nur laufende Messwerte —
 * ihr Zeitstempel ist der Anker, aus dem Verlauf kommt „seit wann“.
 */
export function createNetzReader(deps: NetzReaderDeps): NetzReader {
  const fehlendeQuellen = [...deps.messwert.fehlendeQuellen, ...(deps.stempel ? [] : [KEINE_STEMPEL_QUELLE])];
  let bericht: NetzStateReport | null = null;
  let berechnetUm = Number.NEGATIVE_INFINITY;

  /** Fenster je Reihe, jüngstes zuerst; das ältere liest erst, wer die Woche ganz über der Schwelle durchläuft. */
  const fenster = function* (lesen: (fenster: NetzFenster) => readonly Punkt[]): Generator<readonly Punkt[]> {
    const woche = lesen("woche");
    const [erst] = woche;
    if (!erst) return;
    yield woche;
    yield lesen({ vor: erst.ts });
  };

  const auswerten = (jetzt: Date): NetzStateReport => {
    const jetztMs = jetzt.getTime();
    const gemessen = new Map(deps.messwert.hosts().map((m) => [m.host, m] as const));

    const zustand = (id: string, label: string): NetzStateHost => {
      const m = gemessen.get(id);
      // Der laufende Messwert mit seinem Zeitstempel; ohne beides keinen Schwellen-Alarm.
      const ist = (value: number | null): Punkt | null => (m && m.ts !== null && value !== null ? { ts: m.ts, value } : null);
      const disks = m?.disks ?? [];
      const backups = deps.soll.backups
        .filter((b) => b.host === id)
        .map((b) => ({ id: b.id, taktMs: b.taktSec * 1000, lastOkMs: deps.stempel?.lastOk(id, b.id) ?? null }));
      
      // Dienste und SSD-Dateien (synchron, da sie bereits gesammelt wurden)
      const dienste = (deps.dienste?.sammleSync?.(id) ?? []) as readonly NetzDienst[];
      const ssdDateien = (deps.ssd?.sammleSync?.(id) ?? []) as readonly NetzSSDDatei[];
      
      const alarms = [
        ...disks.map((d) => schwellenAlarm("disk_used", d.mount, ist(d.usedPercent), fenster((f) => deps.messwert.belegung(id, d.mount, f)), NETZ_SCHWELLEN.platte)),
        schwellenAlarm("swap_used", "swap", ist(m?.swapUsedPercent ?? null), fenster((f) => deps.messwert.swap(id, f)), NETZ_SCHWELLEN.swap),
        ...backups.map((b) => backupAlarm(b.id, b.lastOkMs, b.taktMs, jetztMs)),
      ].filter((a): a is NetzAlarm => a !== null);
      
      return {
        id,
        label,
        error: m ? m.error : NOCH_KEIN_MESSWERT,
        level: ampel(alarms),
        disks: disks.slice(0, NETZ_GRENZEN.liste),
        swapUsedPercent: m?.swapUsedPercent ?? null,
        backups: backups.map((b) => ({ id: b.id, lastOk: b.lastOkMs === null ? null : new Date(b.lastOkMs).toISOString() })).slice(0, NETZ_GRENZEN.liste),
        dienste: dienste.slice(0, NETZ_GRENZEN.liste),
        ssdDateien: ssdDateien.slice(0, NETZ_GRENZEN.liste),
        alarms: alarms.slice(0, NETZ_GRENZEN.alarme),
        truncated: abgeschnitten(disks.length, NETZ_GRENZEN.liste) + abgeschnitten(backups.length, NETZ_GRENZEN.liste) + abgeschnitten(alarms.length, NETZ_GRENZEN.alarme),
      };
    };

    const hosts = deps.soll.hosts.map((h) => zustand(h.id, h.label));
    const imSoll = new Set(deps.soll.hosts.map((h) => h.id));
    const nurGemessen = [...gemessen.values()].filter((m) => !imSoll.has(m.host)).sort((a, b) => (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
    hosts.push(...nurGemessen.map((m) => zustand(m.host, m.label)));
    return {
      generatedAt: jetzt.toISOString(),
      hosts: hosts.slice(0, NETZ_GRENZEN.hosts),
      truncated: abgeschnitten(hosts.length, NETZ_GRENZEN.hosts),
      fehlendeQuellen,
    };
  };

  return {
    report() {
      const jetzt = deps.now();
      const alterMs = jetzt.getTime() - berechnetUm;
      // Ein zurückgehender Uhrstand (Zeitsprung) gälte als „jünger als der Takt" und fröre den Bericht bis
      // zum Aufholen ein — er ist dann alt und wird neu ausgewertet.
      if (bericht && alterMs >= 0 && alterMs < NETZ_BERICHT_TAKT_MS) return bericht;
      berechnetUm = jetzt.getTime();
      return (bericht = auswerten(jetzt));
    },
  };
}
