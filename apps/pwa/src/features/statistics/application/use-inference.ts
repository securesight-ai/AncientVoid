import type { InferenceSnapshot, InferenceSourceList } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";

const QUELLEN_KEY = "ancientvoid.inference.quelle";
const FENSTER_KEY = "ancientvoid.inference.fenster";
const POLL_MS = 2_000;
const QUELLEN_MS = 10_000;
const QUELLEN_POOL_MS = 4_000;

/**
 * EPIC-P79: Quellenliste und Snapshot der gewählten Quelle (2 s); Auswahl und Fenster bleiben im Speicher
 * des Rahmens. EPIC-P131: Die Liste wird alle 10 s gelesen — alle 4 s, sobald eine Quelle ein `pool`-Feld
 * trägt, weil ein Kaltstart 5–8 s dauert und „lädt“ sonst ganz fehlt (P118). Nicht schneller: der Hub
 * liest die Brücke ohnehin nur je Sekunde.
 */
export function useInference() {
  const statisticsFrame = useStatisticsFrame();
  const [quellen, setQuellen] = useState<InferenceSourceList | null>(null);
  const hatPool = quellen?.quellen.some((q) => q.pool !== undefined) ?? false;
  const [snap, setSnap] = useState<InferenceSnapshot | null>(null);
  const [auswahl, setAuswahl] = useState<string>(() => statisticsFrame.store.read(QUELLEN_KEY) ?? "");
  const [fensterH, setFensterH] = useState<number>(() => Number(statisticsFrame.store.read(FENSTER_KEY) ?? "24") || 24);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let lebt = true;
    const tick = async () => {
      try {
        const liste = await statisticsFrame.api.inferenceSources();
        if (!lebt) return;
        setQuellen(liste);
        const id = liste.quellen.find((q) => q.id === auswahl)?.id ?? liste.quellen[0]?.id ?? "";
        if (id && id !== auswahl) {
          setAuswahl(id);
          statisticsFrame.store.write(QUELLEN_KEY, id);
        }
      } catch {
        if (lebt) setStale(true);
      }
    };
    // Die Folge richtet sich nach dem letzten Stand: Pool-Quellen wollen öfter (P118, Kaltstart 5–8 s).
    let timer: ReturnType<typeof setTimeout> | null = null;
    const folge = () => {
      timer = setTimeout(async () => {
        await tick();
        if (lebt) folge();
      }, hatPool ? QUELLEN_POOL_MS : QUELLEN_MS);
    };
    void tick().then(() => {
      if (lebt) folge();
    });
    return () => {
      lebt = false;
      if (timer) clearTimeout(timer);
    };
  }, [auswahl, hatPool]);

  useEffect(() => {
    if (!auswahl) return;
    let lebt = true;
    const poll = async () => {
      try {
        const s = await statisticsFrame.api.inferenceSnapshot(auswahl, fensterH);
        if (!lebt) return;
        setSnap(s);
        setStale(false);
      } catch {
        if (lebt) setStale(true);
      }
    };
    void poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      lebt = false;
      clearInterval(timer);
    };
  }, [auswahl, fensterH]);

  const selectQuelle = (id: string) => {
    setAuswahl(id);
    statisticsFrame.store.write(QUELLEN_KEY, id);
  };
  const selectFenster = (h: number) => {
    setFensterH(h);
    statisticsFrame.store.write(FENSTER_KEY, String(h));
  };
  return { quellen, snap, auswahl, fensterH, stale, selectQuelle, selectFenster };
}
