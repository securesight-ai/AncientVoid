import type { InferenceSnapshot, InferenceSourceList } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";

const QUELLEN_KEY = "ancientvoid.inference.quelle";
const FENSTER_KEY = "ancientvoid.inference.fenster";
const POLL_MS = 2_000;

/** EPIC-P79: Quellenliste (10 s) und Snapshot der gewählten Quelle (2 s); Auswahl und Fenster bleiben im Speicher des Rahmens. */
export function useInference() {
  const statisticsFrame = useStatisticsFrame();
  const [quellen, setQuellen] = useState<InferenceSourceList | null>(null);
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
    void tick();
    const timer = setInterval(tick, 10_000);
    return () => {
      lebt = false;
      clearInterval(timer);
    };
  }, [auswahl]);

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
