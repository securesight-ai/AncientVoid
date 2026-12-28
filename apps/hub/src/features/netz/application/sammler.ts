/**
 * EPIC-P110 T110.3 (ADR-0173): der Sammler der Abzüge. Er holt je Quelle im Takt den laufenden Abzug,
 * schreibt ihn in den Speicher und führt dabei das Soll der Dienste mit: Seit wann fehlt ein Soll-Dienst
 * auf seinem Host. Ein hängender Durchgang stapelt sich nicht; ein Fehler bleibt als Meldung des Hosts stehen.
 */
import type { Abzug, LeseRate } from "../domain/abzug.ts";
import type { NetzQuelle, NetzSoll, NetzStore } from "./ports.ts";
import { sollIst } from "../domain/dienste.ts";
import { NETZ_LESE } from "../domain/leserate.ts";

export interface NetzAbzugSammler {
  start(): void;
  stop(): void;
  /** Ein Durchgang für eine Quelle; läuft schon einer, passiert nichts. Wirft nicht. */
  tick(id: string): Promise<void>;
  /** Liest die nächtliche Reihe des eigenen Hosts, wenn die letzte einen Tag alt ist. Wirft nicht. */
  nachtTick(id: string): Promise<void>;
  /** Misst die Lesegeschwindigkeit des eigenen Hosts, wenn die letzte Messung einen Takt alt ist. Wirft nicht. */
  leserateTick(id: string): Promise<void>;
}

export interface NetzAbzugSammlerDeps {
  store: NetzStore;
  quellen: readonly NetzQuelle[];
  soll: NetzSoll;
  now(): number;
  /** Liest die Lesegeschwindigkeiten aus einem Abzug der Reihe `leserate`. */
  leseraten(abzug: Abzug): readonly LeseRate[];
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

const fehlerText = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 200);

export function createNetzAbzugSammler(deps: NetzAbzugSammlerDeps): NetzAbzugSammler {
  const quellen = new Map(deps.quellen.map((quelle) => [quelle.id, { quelle, laeuft: false, fehler: null as string | null }]));
  const timers: ReturnType<typeof setInterval>[] = [];
  let gestoppt = false;

  /** Soll/Ist nach einem gelungenen Abzug: der Anfang einer Abweichung bleibt stehen, bis der Dienst wieder läuft. */
  function sollFuehren(host: string, abzug: Abzug, ts: number): void {
    const stand = deps.store.stand(host);
    if (!stand) return;
    for (const dienst of deps.soll.dienste) {
      if (dienst.host !== host) continue;
      const ist = sollIst(dienst.pruefung, stand.dienste, stand.sockets, abzug);
      if (ist === "laeuft") deps.store.sollLaeuftEintragen(host, dienst.name);
      else if (ist === "fehlt") deps.store.sollFehltEintragen(host, dienst.name, deps.store.sollFehltSeit(host, dienst.name) ?? ts);
    }
  }

  async function tick(id: string): Promise<void> {
    const zustand = quellen.get(id);
    if (!zustand || zustand.laeuft) return;
    zustand.laeuft = true;
    const ts = deps.now();
    try {
      const abzug = await zustand.quelle.abrufen("abzug");
      if (abzug.modus !== "abzug") throw new Error(`der Schlüssel liest nur die Reihe „${abzug.modus}“`);
      if (gestoppt) return;
      deps.store.eintragen(id, ts, zustand.quelle.intervalSec, abzug);
      sollFuehren(id, abzug, ts);
      zustand.fehler = null;
    } catch (error) {
      const fehler = fehlerText(error);
      if (zustand.fehler === null) deps.logger.warn("netz source failed", { host: id, error: fehler });
      zustand.fehler = fehler;
      if (!gestoppt) {
        try {
          deps.store.ausfallEintragen(id, ts, fehler);
        } catch (nachfolger) {
          // Der Abzug scheiterte, und seine Meldung ließ sich nicht festhalten: beim nächsten Durchgang wieder.
          deps.logger.warn("netz store failed", { host: id, error: fehlerText(nachfolger) });
        }
      }
    } finally {
      zustand.laeuft = false;
    }
  }

  /** Eine Reihe, die höchstens einmal je Tag und nur auf dem eigenen Host läuft. */
  function taeglich(auftrag: "nacht" | "leserate", zuletztGespeichert: (id: string) => number, ablegen: (id: string, ts: number, intervalSec: number, abzug: Abzug) => void) {
    const versucht = new Map<string, number>();
    return async (id: string): Promise<void> => {
      const zustand = quellen.get(id);
      // Nur der eigene Host: Ein Schlüssel auf einem Host ohne Hub liest genau eine Reihe (ADR-0173).
      if (!zustand || zustand.quelle.art !== "hub") return;
      const ts = deps.now();
      try {
        // Der Speicher zählt über Neustarts hinweg; die Merkliste deckt Läufe ohne Ergebnis.
        const zuletzt = Math.max(versucht.get(id) ?? 0, zuletztGespeichert(id));
        if (ts - zuletzt < NETZ_LESE.taktMs) return;
        versucht.set(id, ts);
        const abzug = await zustand.quelle.abrufen(auftrag);
        if (abzug.modus !== auftrag) throw new Error(`erwartet war die Reihe „${auftrag}“, gelesen „${abzug.modus}“`);
        if (!gestoppt) ablegen(id, ts, zustand.quelle.intervalSec, abzug);
      } catch (error) {
        deps.logger.warn("netz daily run failed", { host: id, reihe: auftrag, error: fehlerText(error) });
      }
    };
  }
  const leserateTick = taeglich(
    "leserate",
    (id) => Math.max(0, ...deps.store.leseraten(id).map((m) => m.ts)),
    (id, ts, _intervalSec, abzug) => deps.store.leseratenEintragen(id, ts, deps.leseraten(abzug)),
  );
  const nachtTick = taeglich(
    "nacht",
    (id) => deps.store.nachtlauf(id, 0)?.ts ?? 0,
    (id, ts, intervalSec, abzug) => deps.store.eintragen(id, ts, intervalSec, abzug),
  );

  return {
    start() {
      for (const { quelle } of quellen.values()) {
        void tick(quelle.id);
        const timer = setInterval(() => void tick(quelle.id), quelle.intervalSec * 1000);
        timer.unref?.();
        timers.push(timer);
        // Nacheinander: beide lesen viel von der Platte, gleichzeitig verfälschten sie die Messung.
        const tageslauf = () => void nachtTick(quelle.id).then(() => leserateTick(quelle.id));
        tageslauf();
        const stuendlich = setInterval(tageslauf, 3_600_000);
        stuendlich.unref?.();
        timers.push(stuendlich);
      }
    },
    stop() {
      gestoppt = true;
      for (const timer of timers) clearInterval(timer);
    },
    tick,
    leserateTick,
    nachtTick,
  };
}
