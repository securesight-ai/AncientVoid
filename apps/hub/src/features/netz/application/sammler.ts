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

  const gemessen = new Map<string, number>();
  async function leserateTick(id: string): Promise<void> {
    const zustand = quellen.get(id);
    // Nur der eigene Host: Ein Schlüssel auf einem Host ohne Hub liest genau eine Reihe (ADR-0173).
    if (!zustand || zustand.quelle.art !== "hub") return;
    const ts = deps.now();
    try {
      // Der Speicher zählt über Neustarts hinweg; die Merkliste deckt Hosts ohne eine große Datei.
      const zuletzt = Math.max(gemessen.get(id) ?? 0, ...deps.store.leseraten(id).map((m) => m.ts));
      if (ts - zuletzt < NETZ_LESE.taktMs) return;
      gemessen.set(id, ts);
      const abzug = await zustand.quelle.abrufen("leserate");
      if (!gestoppt) deps.store.leseratenEintragen(id, ts, deps.leseraten(abzug));
    } catch (error) {
      deps.logger.warn("netz read speed failed", { host: id, error: fehlerText(error) });
    }
  }

  return {
    start() {
      for (const { quelle } of quellen.values()) {
        void tick(quelle.id);
        const timer = setInterval(() => void tick(quelle.id), quelle.intervalSec * 1000);
        timer.unref?.();
        timers.push(timer);
        void leserateTick(quelle.id);
        const stuendlich = setInterval(() => void leserateTick(quelle.id), 3_600_000);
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
  };
}
