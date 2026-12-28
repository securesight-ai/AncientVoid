import type { NetzHostAbzug } from "@ancientvoid/contracts";
import type { NetzAbzugPort, NetzSoll } from "./ports.ts";

export interface NetzAbzugReader {
  report(): NetzHostAbzug;
}

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

/**
 * EPIC-P110 T110.7 (ADR-0173 §4): der eigene Abzug dieses Hubs als Antwort für den Home-Hub — das Ist ohne
 * Bewertung: Dienste, RAID-Fehler, Stempel und der Beginn jeder Soll-Abweichung. Nur dieser eine Host;
 * was der Hub über andere Hosts weiß (SSH-Hosts, eigene Peers), geht den lesenden Hub nichts an.
 */
export function createNetzAbzugReader(deps: { abzug: NetzAbzugPort; soll: NetzSoll; id: string; label: string }): NetzAbzugReader {
  return {
    report(): NetzHostAbzug {
      const sicht = deps.abzug.host(deps.id);
      return {
        id: deps.id,
        label: deps.label,
        gesammeltUm: sicht.gesammeltUm,
        fehler: sicht.fehler,
        dienste: sicht.dienste.map((d) => ({ id: d.id, art: d.art, status: d.status, seit: iso(d.seitMs), exitCode: d.exitCode, beendet: iso(d.beendetMs) })),
        raid: sicht.raid.map((r) => ({ name: r.name, ebene: r.ebene, aktive: r.aktive, mitglieder: r.mitglieder, seit: iso(r.seitMs) })),
        stempel: sicht.stempel.map((z) => ({ kennung: z.kennung, zeit: iso(z.zeitMs), bytes: z.bytes, inhalt: z.inhalt, fehler: z.fehler })),
        sollFehltSeit: deps.soll.dienste.flatMap((d) => {
          const seitMs = d.host === deps.id ? deps.abzug.sollFehltSeit(deps.id, d.name) : null;
          // Ohne Zeitanker keine Abweichung (Ruhe, ADR-0154).
          return seitMs === null ? [] : [{ dienst: d.name, seit: new Date(seitMs).toISOString() }];
        }),
      };
    },
  };
}
