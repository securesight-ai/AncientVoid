/**
 * EPIC-P110 T110.10: der Prüfbericht des Traumzyklus, bei jedem Abruf aus dem letzten Stand gerechnet.
 */
import type { NetzDatenorte, NetzTraumReport } from "@ancientvoid/contracts";
import { traumBefunde } from "../domain/traum.ts";
import type { NetzAbzugPort } from "./ports.ts";
import type { NetzReader } from "./state.ts";

const GRENZE = 500;
const RANG = { crit: 0, warn: 1, info: 2 } as const;

export interface NetzTraumReader {
  report(): NetzTraumReport;
}

export function createNetzTraumReader(deps: { state: NetzReader; abzug: NetzAbzugPort; datei: NetzDatenorte; now(): Date }): NetzTraumReader {
  return {
    report() {
      const jetzt = deps.now();
      const hosts = deps.state.report().hosts.map((h) => {
        const sicht = deps.abzug.host(h.id);
        // Aus einem nicht aktuellen Abzug folgt nichts (Ruhe); die Nacht-Reihe gilt für sich.
        return { host: h.id, alarme: h.alarms, dienste: sicht.fehler === null ? sicht.dienste : [], nacht: deps.abzug.nacht(h.id), ohneKopie: deps.datei.dataStores.filter((d) => d.host === h.id && d.backup === undefined && d.klasse !== "kalt") };
      });
      const befunde = hosts.flatMap((h) => traumBefunde(h, jetzt.getTime())).sort((a, b) => RANG[a.stufe] - RANG[b.stufe]);
      return {
        generatedAt: jetzt.toISOString(),
        befunde: befunde.slice(0, GRENZE),
        truncated: Math.max(0, befunde.length - GRENZE),
        ohneNachtlauf: hosts.filter((h) => !h.nacht).map((h) => h.host),
        meldungen: hosts.flatMap((h) => (h.nacht?.meldungen ?? []).map((m) => `${h.host}: ${m}`.slice(0, 300))).slice(0, 100),
      };
    },
  };
}
