import { InferencePoolModellDetail, InferencePoolStatus, type PoolModell } from "@ancientvoid/contracts";
import { loomReading, type LoomBuch } from "../domain/loom.ts";
import type { EngineAdapter, Quelle } from "./adapter-types.ts";

/**
 * EPIC-P131 T131.7 (ADR-0184 §8): der Adapter `pool` — ein Konfigurationseintrag (die Brücke auf
 * Loopback des Hub-Rechners) wird zu **einer Quelle je Katalogmodell** (`aufloesen`), und jede Quelle
 * liest ihr Detail bei der Brücke (`lese`). Ein nicht geladenes Modell braucht keinen Abruf: sein
 * Listeneintrag genügt (K2 — keine Anfrage ohne Anlass). Vorige Lesungen je Quelle halten die
 * Fenster-Rate aus Zähler-Deltas und den Verlauf der Echtzeit-Rate; beides ist flüchtig (K7: die
 * Verteilungen überleben im Request-Store des Hubs).
 *
 * Die Kennung der Brücke ist öffentlich (`scripts/evo/catalog.mjs`, kein Zugangsschutz gegenüber
 * lokalen Benutzern) — sie hier zu nennen ist keine Geheimnisübergabe.
 */
export const BRUECKE_KENNUNG = "ancientvoid-local";
const KOPF = { authorization: `Bearer ${BRUECKE_KENNUNG}` };

export function poolAdapter(): EngineAdapter {
  const buecher = new Map<string, LoomBuch>();
  const verlaeufe = new Map<string, number[]>();
  const basis = (q: Quelle): string => q.url.replace(/\/+$/, "");

  return {
    art: "pool",
    async aufloesen(q, hol) {
      const liste = InferencePoolStatus.parse(JSON.parse(await hol(`${basis(q)}/v1/status`, "application/json", KOPF)));
      return liste.modelle.map((m) => ({ id: m.id, label: m.label, kurz: m }));
    },
    async lese(q, hol, umgebung) {
      const teil = q.teil;
      if (!teil?.kurz) throw new Error("Pool-Quelle ohne Listeneintrag — die Brücke hat dieses Modell noch nicht gemeldet");
      const nowMs = umgebung.now().getTime();
      // Nicht geladen: der Listeneintrag ist das ganze Detail (alles weitere bleibt null).
      const modell: PoolModell =
        teil.kurz.zustand === "verfügbar"
          ? { ...teil.kurz, zaehler: null, histogramm: null, kv: null, sonde: { metrics: null, health: null, usageStrom: "nicht_gefragt" }, wortlaut: null, antworten: [] }
          : InferencePoolModellDetail.parse(JSON.parse(await hol(`${basis(q)}/v1/status/${encodeURIComponent(teil.id)}`, "application/json", KOPF))).modell;
      const stand = loomReading({ modell, alterS: null, prev: buecher.get(q.id) ?? null, nowMs, verlauf: verlaeufe.get(q.id) ?? [] });
      if (stand.buch) buecher.set(q.id, stand.buch);
      // Der Verlauf trägt die aktuelle Rate ab der ersten Lesung — nicht erst ab der zweiten.
      if (stand.reading.live?.decodeTokS != null) {
        const verlauf = [...(verlaeufe.get(q.id) ?? []), stand.reading.live.decodeTokS].slice(-120);
        verlaeufe.set(q.id, verlauf);
        stand.reading.history.decodeTokS = verlauf;
      }
      q.pool = stand.pool;
      return stand.reading;
    },
  };
}
