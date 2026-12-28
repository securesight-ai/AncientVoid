import { NETZ_GRENZEN, type NetzAlarm, type NetzStateHost, type NetzStateReport } from "@ancientvoid/contracts";
import { ampel, backupAlarm, dienstAlarme, leseAlarm, NETZ_SCHWELLEN, raidAlarme, schwellenAlarm, sollAlarm } from "../domain/alarme.ts";
import type { Punkt } from "../domain/reihe.ts";
import type { NetzAbzugPort, NetzFenster, NetzMesswertPort, NetzSoll, NetzStempelPort } from "./ports.ts";

/**
 * Wie lange ein berechneter Bericht gilt (Ruhe, ADR-0154): Auswerten liest Verläufe, ein Pollen
 * der Oberfläche soll das nicht je Abruf zahlen. `generatedAt` nennt den Stand.
 */
export const NETZ_BERICHT_TAKT_MS = 30_000;

export interface NetzReaderDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; dann bleibt `lastOk` unbekannt und ohne Alarm, und der Bericht nennt die Quelle. */
  stempel: NetzStempelPort | null;
  soll: NetzSoll;
  /** Der letzte Abzug je Host; seine Alarme zählt der Bericht nur, solange der Abzug aktuell ist (Ruhe). */
  abzug: NetzAbzugPort;
  /** false = es sammelt niemand; dann steht `abzug` in den fehlenden Quellen. */
  sammelt: boolean;
  now(): Date;
}

export interface NetzReader {
  /** Der Bericht; innerhalb des Takts der zuletzt berechnete. */
  report(): NetzStateReport;
}

/** Wie hostmetrics eine Quelle ohne Durchgang nennt — hier: ein Host des Solls ohne Messwert. */
const NOCH_KEIN_MESSWERT = "noch kein Messwert";

const abgeschnitten = (anzahl: number, grenze: number): number => Math.max(0, anzahl - grenze);

/** Fehlende Quelle, wenn keine Stempel-Quelle gebunden bzw. kein Sammler läuft. */
const KEINE_STEMPEL_QUELLE = "stempel";
const KEINE_ABZUG_QUELLE = "abzug";

/**
 * EPIC-P110 (ADR-0154): das Read-Model des Netz-Zustands. Die Hosts stehen in der Reihenfolge der
 * Soll-Liste; was nur gemessen wird, folgt sortiert. Bewertet werden nur laufende Messwerte —
 * ihr Zeitstempel ist der Anker, aus dem Verlauf kommt „seit wann“.
 */
export function createNetzReader(deps: NetzReaderDeps): NetzReader {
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

    const zustand = (id: string, label: string, warumd: string | null = null): NetzStateHost => {
      const m = gemessen.get(id);
      // Der laufende Messwert mit seinem Zeitstempel; ohne beides keinen Schwellen-Alarm.
      const ist = (value: number | null): Punkt | null => (m && m.ts !== null && value !== null ? { ts: m.ts, value } : null);
      const disks = m?.disks ?? [];
      const backups = deps.soll.backups
        .filter((b) => b.host === id)
        .map((b) => ({ id: b.id, taktMs: b.taktSec * 1000, lastOkMs: deps.stempel?.lastOk(id, b.id) ?? null }));
      // Aus dem Abzug (ADR-0173): fehlgeschlagene Units, RAIDs ohne Redundanz, Dienste des Solls, die fehlen.
      const sicht = deps.abzug.host(id);
      const abzugAlarme =
        sicht.fehler !== null
          ? []
          : [
              ...dienstAlarme(sicht.dienste),
              ...raidAlarme(sicht.raid),
              ...deps.soll.dienste.flatMap((d) => {
                const gefundener = d.host === id ? sollAlarm(d.name, deps.abzug.sollFehltSeit(id, d.name)) : null;
                return gefundener ? [gefundener] : [];
              }),
            ];
      const alarms = [
        ...disks.map((d) => schwellenAlarm("disk_used", d.mount, ist(d.usedPercent), fenster((f) => deps.messwert.belegung(id, d.mount, f)), NETZ_SCHWELLEN.platte)),
        schwellenAlarm("swap_used", "swap", ist(m?.swapUsedPercent ?? null), fenster((f) => deps.messwert.swap(id, f)), NETZ_SCHWELLEN.swap),
        ...backups.map((b) => backupAlarm(b.id, b.lastOkMs, b.taktMs, jetztMs)),
        ...abzugAlarme,
        // Gilt über den laufenden Abzug hinaus: die Messung läuft täglich und verfällt selbst.
        ...deps.abzug.leseBefunde(id).map((b) => leseAlarm(b.pfad, b.seitMs)),
      ].filter((a): a is NetzAlarm => a !== null);
      return {
        id,
        label,
        warumd,
        error: m ? m.error : NOCH_KEIN_MESSWERT,
        level: ampel(alarms),
        disks: disks.slice(0, NETZ_GRENZEN.liste),
        swapUsedPercent: m?.swapUsedPercent ?? null,
        backups: backups.map((b) => ({ id: b.id, lastOk: b.lastOkMs === null ? null : new Date(b.lastOkMs).toISOString() })).slice(0, NETZ_GRENZEN.liste),
        alarms: alarms.slice(0, NETZ_GRENZEN.alarme),
        truncated: abgeschnitten(disks.length, NETZ_GRENZEN.liste) + abgeschnitten(backups.length, NETZ_GRENZEN.liste) + abgeschnitten(alarms.length, NETZ_GRENZEN.alarme),
      };
    };

    const hosts = deps.soll.hosts.map((h) => zustand(h.id, h.label, h.warumd ?? null));
    const imSoll = new Set(deps.soll.hosts.map((h) => h.id));
    const nurGemessen = [...gemessen.values()].filter((m) => !imSoll.has(m.host)).sort((a, b) => (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
    hosts.push(...nurGemessen.map((m) => zustand(m.host, m.label)));
    // Je Auswertung gelesen: eine Quelle, die erst später scheitert (etwa Restic), steht ab da im Bericht.
    const fehlendeQuellen = [...deps.messwert.fehlendeQuellen, ...(deps.stempel ? deps.stempel.fehlendeQuellen : [KEINE_STEMPEL_QUELLE]), ...(deps.sammelt ? [] : [KEINE_ABZUG_QUELLE])];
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
