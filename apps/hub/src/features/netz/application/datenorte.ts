import { type NetzDatenorte, type NetzDatenorteReport, type NetzDatenort, type NetzKlasse } from "@ancientvoid/contracts";
import { netzFehlendeQuellen } from "./sicht.ts";
import type { NetzAbzugPort, NetzStempelPort } from "./ports.ts";

export interface NetzDatenorteReader {
  /** Die Datenorte der gewählten Klasse mit ihrem Ist-Zustand; `null` wählt alle. */
  report(klasse: NetzKlasse | null): NetzDatenorteReport;
}

export interface NetzDatenorteReaderDeps {
  datei: NetzDatenorte;
  abzug: NetzAbzugPort;
  stempel: NetzStempelPort;
  /** false = kein Sammler läuft; dann steht `abzug` in den fehlenden Quellen. */
  sammelt: boolean;
}

/**
 * EPIC-P110 T110.6 (AC-P110-2): Soll × Ist der Datenorte. Der Ist-Zustand eines Orts ist der Stempel unter
 * seiner Kennung auf dem Host: gibt es ihn, stehen Größe und letzte Änderung dort; meldet er „Datei nicht
 * vorhanden“, fehlt der Ort; ohne Stempel weiß der Hub nichts. Das Backup nennt seinen letzten Erfolg.
 */
export function createNetzDatenorteReader(deps: NetzDatenorteReaderDeps): NetzDatenorteReader {
  const ort = (d: NetzDatenorte["dataStores"][number]): NetzDatenort => {
    const stempel = deps.abzug.host(d.host).stempel.find((s) => s.kennung === d.id);
    const da = stempel?.fehler === null;
    const backup = d.backup === undefined ? undefined : deps.datei.backups.find((b) => b.id === d.backup);
    // Der letzte Erfolg gehört zum Host des Backups, nicht zum Host des Orts, den es sichert.
    const lastOkMs = backup ? deps.stempel.lastOk(backup.host, backup.id) : null;
    return {
      id: d.id,
      host: d.host,
      klasse: d.klasse,
      pfad: d.pfad,
      zugriff: d.zugriff,
      geraet: d.geraet ?? null,
      warumd: deps.datei.hosts.find((h) => h.id === d.host)?.warumd ?? null,
      ist: {
        existiert: stempel === undefined ? null : da ? true : stempel.fehler.startsWith("Datei nicht vorhanden") ? false : null,
        bytes: da ? stempel.bytes : null,
        geaendertUm: da && stempel.zeitMs !== null ? new Date(stempel.zeitMs).toISOString() : null,
        backup:
          backup === undefined
            ? null
            : {
                id: backup.id,
                pfad: backup.pfad,
                taktSec: backup.taktSec,
                verifizierung: backup.verifizierung,
                lastOk: lastOkMs === null ? null : new Date(lastOkMs).toISOString(),
              },
      },
    };
  };
  return {
    report(klasse) {
      const orte = deps.datei.dataStores.filter((d) => klasse === null || d.klasse === klasse).map(ort);
      return {
        stand: deps.datei.stand,
        quelle: deps.datei.quelle,
        klasse,
        orte,
        fehlendeQuellen: netzFehlendeQuellen(deps.datei.hosts, deps.abzug, deps.sammelt),
      };
    },
  };
}
