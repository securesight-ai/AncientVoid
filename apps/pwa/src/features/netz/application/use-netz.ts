import { useEffect, useRef, useState } from "preact/hooks";
import type { NetzDatenorteReport, NetzDiensteReport, NetzKlasse, NetzStateReport, NetzTraeumeReport, NetzTraumReport } from "@ancientvoid/contracts";
import { useNetzFrame } from "./frame-context.ts";
import { parseNetzFilter, type NetzFilter } from "../domain/netz-model.ts";
import type { NetzTab } from "../domain/netz-tabs.ts";

export interface NetzBericht<T> {
  wert: T | null;
  /** Meldung des letzten scheiternden Lesens; leer, wenn es gelang. */
  fehler: string;
}

/**
 * Ein Bericht im Takt: Der vorige Stand bleibt stehen, solange ein Lesen scheitert oder noch läuft (kein
 * Flackern beim Wechsel); der Fehler steht daneben. Ohne `aktiv` liest der Hook nicht — ein Reiter, der nicht
 * gezeigt wird, fragt nichts. Ändert sich `schluss`, ist es eine andere Abfrage: Dann liest der Hook sofort
 * neu und lässt den Stand der alten Frage fallen. Endet mit dem Unmount.
 */
export function useNetzBericht<T>(laden: () => Promise<T>, aktiv: boolean, taktMs: number, schluss = ""): NetzBericht<T> {
  const [wert, setWert] = useState<T | null>(null);
  const [fehler, setFehler] = useState("");
  const ladenRef = useRef(laden);
  ladenRef.current = laden;
  const schlussRef = useRef(schluss);

  useEffect(() => {
    if (!aktiv) return;
    if (schlussRef.current !== schluss) {
      // Eine andere Abfrage: ihr alter Stand gehört nicht mehr auf die Seite.
      schlussRef.current = schluss;
      setWert(null);
      setFehler("");
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const next = await ladenRef.current();
        if (!alive) return;
        setWert(next);
        setFehler("");
      } catch (e: unknown) {
        if (alive) setFehler(e instanceof Error ? e.message : String(e));
      } finally {
        if (alive) timer = setTimeout(() => void poll(), taktMs);
      }
    };
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [aktiv, taktMs, schluss]);

  return { wert, fehler };
}

const FILTER_KEY = "ancientvoid.netz.v1";
/** Der Zustand ist der kleine Bericht (unter 4 KB) und wechselt langsam; die Listen holt nur der Reiter, der sie zeigt. */
const TAKT = { zustand: 15_000, dienste: 30_000, datenorte: 60_000, traeume: 60_000 } as const;

/** Der Host-Filter, gerätelokal: beim ersten Rendern gelesen, bei jeder Wahl gespeichert. */
export function useNetzFilter(): [NetzFilter, (next: NetzFilter) => void] {
  const { store } = useNetzFrame();
  const [filter, setFilter] = useState<NetzFilter>(() => parseNetzFilter(store.read(FILTER_KEY)));
  const setze = (next: NetzFilter): void => {
    setFilter(next);
    store.write(FILTER_KEY, JSON.stringify(next));
  };
  return [filter, setze];
}

export interface NetzSeite {
  zustand: NetzBericht<NetzStateReport>;
  /** Nur gelesen, solange ein Reiter offen ist, der sie braucht: Hardware (RAID) und Dienste. */
  dienste: NetzBericht<NetzDiensteReport>;
  /** Nur gelesen, solange der Reiter „Datenorte“ offen ist — die Klasse ist Teil der Abfrage. */
  datenorte: NetzBericht<NetzDatenorteReport>;
  /** Nur gelesen, solange der Reiter „Träume“ offen ist. */
  traum: NetzBericht<NetzTraumReport>;
  traeume: NetzBericht<NetzTraeumeReport>;
  klasse: NetzKlasse | null;
  setKlasse: (next: NetzKlasse | null) => void;
}

/** Die Daten der Seite: was der geöffnete Reiter braucht, im Takt; die Präsentation zeigt nur. */
export function useNetzSeite(tab: NetzTab | null): NetzSeite {
  const { api } = useNetzFrame();
  const [klasse, setKlasse] = useState<NetzKlasse | null>(null);
  return {
    zustand: useNetzBericht(api.zustand, true, TAKT.zustand),
    dienste: useNetzBericht(api.dienste, tab === "hardware" || tab === "dienste", TAKT.dienste),
    datenorte: useNetzBericht(() => api.datenorte(klasse), tab === "datenorte", TAKT.datenorte, klasse ?? ""),
    traum: useNetzBericht(api.traum, tab === "traeume", TAKT.traeume),
    traeume: useNetzBericht(api.traeume, tab === "traeume", TAKT.traeume),
    klasse,
    setKlasse,
  };
}
