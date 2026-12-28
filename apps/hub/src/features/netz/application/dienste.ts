import { NETZ_GRENZEN, type NetzDiensteHost, type NetzDiensteReport, type NetzDienstStatus } from "@ancientvoid/contracts";
import { NOCH_KEIN_ABZUG } from "./sicht.ts";
import type { NetzAbzugPort, NetzSoll } from "./ports.ts";
import { sollName } from "../domain/dienste.ts";

export interface NetzDiensteReader {
  report(): NetzDiensteReport;
}

export interface NetzDiensteReaderDeps {
  abzug: NetzAbzugPort;
  soll: NetzSoll;
  /** false = kein Sammler läuft; dann steht `abzug` in den fehlenden Quellen. */
  sammelt: boolean;
}

/**
 * Reihenfolge der Liste: was fehlgeschlagen ist, steht vor dem, was läuft, und das vor dem, was stillsteht;
 * innerhalb nach Name ohne Rücksicht auf Groß- und Kleinschreibung.
 */
const RANG: Record<NetzDienstStatus, number> = { failed: 0, running: 1, stopped: 2, unknown: 3 };
const vergleiche = (a: { status: NetzDienstStatus; name: string }, b: { status: NetzDienstStatus; name: string }): number => {
  const [x, y] = [a.name.toLowerCase(), b.name.toLowerCase()];
  return RANG[a.status] - RANG[b.status] || (x < y ? -1 : x > y ? 1 : 0);
};

/**
 * EPIC-P110 T110.3 (ADR-0173): die Dienste-Liste je Host aus dem letzten Abzug. Die Hosts stehen in der
 * Reihenfolge der Soll-Liste; was nur gesammelt wird, folgt sortiert. Ein Host ohne Abzug steht mit der
 * Meldung dabei — die Liste lückt nicht, sie sagt, warum sie fehlt.
 */
export function createNetzDiensteReader(deps: NetzDiensteReaderDeps): NetzDiensteReader {
  return {
    report(): NetzDiensteReport {
      const imSoll = new Set(deps.soll.hosts.map((h) => h.id));
      const nurGesammelt = deps.abzug
        .hosts()
        .filter((id) => !imSoll.has(id))
        .sort();
      const hosts = [...deps.soll.hosts, ...nurGesammelt.map((id) => ({ id, label: id }))].map(({ id, label }): NetzDiensteHost => {
        const sicht = deps.abzug.host(id);
        const dienste = [...sicht.dienste].sort(vergleiche);
        const eintraege = deps.soll.dienste.filter((d) => d.host === id);
        return {
          id,
          label,
          gesammeltUm: sicht.gesammeltUm,
          fehler: sicht.fehler,
          dienste: dienste.slice(0, NETZ_GRENZEN.dienste).map((d) => ({
            id: d.id,
            art: d.art,
            name: d.name.slice(0, 200),
            status: d.status,
            seit: d.seitMs === null ? null : new Date(d.seitMs).toISOString(),
            ramMb: d.ramBytes === null ? null : Math.round(d.ramBytes / 2 ** 20),
            cpuPercent: d.cpuPercent === null ? null : Math.round(d.cpuPercent),
            soll: sollName(eintraege, d),
          })),
          truncated: Math.max(0, dienste.length - NETZ_GRENZEN.dienste),
        };
      });
      // Ein Host des Solls, den niemand abruft (kein Stand, keine Meldung): die Abzüge der anderen Hubs fehlen.
      const ohneAbruf = deps.soll.hosts.some((h) => {
        const sicht = deps.abzug.host(h.id);
        return sicht.gesammeltUm === null && sicht.fehler === NOCH_KEIN_ABZUG;
      });
      return {
        hosts: hosts.slice(0, NETZ_GRENZEN.hosts),
        truncated: Math.max(0, hosts.length - NETZ_GRENZEN.hosts),
        fehlendeQuellen: [...(deps.sammelt ? [] : ["abzug"]), ...(ohneAbruf ? ["peers"] : [])],
      };
    },
  };
}
