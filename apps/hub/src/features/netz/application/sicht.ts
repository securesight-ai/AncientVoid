/**
 * EPIC-P110 T110.3 (ADR-0173): die Sicht auf den letzten Abzug eines Hosts, wie die Berichte ihn lesen.
 * Ein Stand gilt, bis er doppelt so alt ist wie der Takt seiner Quelle (mindestens 30 s): Auch ein
 * stillstehender Sammler wird so sichtbar (K9), nicht nur ein gescheiterter Abzug.
 */
import type { NetzAbzugPort, NetzHostSicht, NetzStore } from "./ports.ts";
import { meldungen } from "../domain/abzug.ts";
import { leseBefunde } from "../domain/leserate.ts";

export const NETZ_MIN_FRIST_MS = 30_000;
/** So lange gilt eine nächtliche Reihe; sie läuft täglich. */
const NACHT_GUELTIG_MS = 3 * 86_400_000;
export const NOCH_KEIN_ABZUG = "noch kein Abzug";

/** Was die Berichte an Quellen nicht lesen können: ohne Sammler `abzug`; `peers`, wenn ein Host des Solls gar keinen Abzug hat. */
export function netzFehlendeQuellen(hosts: readonly { readonly id: string }[], abzug: NetzAbzugPort, sammelt: boolean): string[] {
  const ohneAbruf = hosts.some((h) => {
    const sicht = abzug.host(h.id);
    return sicht.gesammeltUm === null && sicht.fehler === NOCH_KEIN_ABZUG;
  });
  return [...(sammelt ? [] : ["abzug"]), ...(ohneAbruf ? ["peers"] : [])];
}

export function createNetzAbzugSicht(store: NetzStore, now: () => number): NetzAbzugPort {
  return {
    hosts: () => store.hosts(),
    host(id): NetzHostSicht {
      const stand = store.stand(id);
      const ausfall = store.ausfall(id);
      let fehler = ausfall?.fehler ?? null;
      if (stand) {
        const alterMs = now() - stand.ts;
        if (fehler === null && alterMs > Math.max(NETZ_MIN_FRIST_MS, stand.intervalSec * 2000)) fehler = `keine Antwort seit ${Math.round(alterMs / 1000)} s`;
      } else if (fehler === null) {
        fehler = NOCH_KEIN_ABZUG;
      }
      return {
        gesammeltUm: stand ? new Date(stand.ts).toISOString() : null,
        fehler,
        dienste: stand?.dienste ?? [],
        sockets: stand?.sockets ?? [],
        raid: stand?.raid ?? [],
        stempel: stand?.stempel ?? [],
        meldungen: stand ? [...new Set(meldungen(stand.abzug, ""))] : [],
      };
    },
    sollFehltSeit: (host, dienst) => store.sollFehltSeit(host, dienst),
    leseBefunde: (host) => leseBefunde(store.leseraten(host), now()),
    nacht: (host) => store.nachtlauf(host, now() - NACHT_GUELTIG_MS),
  };
}
