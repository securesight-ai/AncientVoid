import { useRef, useState, useEffect } from "preact/hooks";
import { createQuellvorrat, type Quellstand, type QuellVorrat } from "./quellenvorrat.ts";
import { quellenFenster, type LaufenderEintrag } from "../domain/quellen-fenster.ts";
import type { ChatQuellen } from "@ancientvoid/contracts";

/**
 * Quellen der letzten Antwort (Plan Punkt 3). Die Abfrage gehört in diese Datei und nicht in die
 * Fläche: sie läuft erst, wenn die Schublade öffnet, und ihr Ergebnis bleibt für genau diese
 * Antwort gemerkt (Regel N25 — Ablaufsteuerung in `application/`).
 */
export function useQuellen(
  offen: boolean,
  sitzungsId: string | null,
  eintraege: readonly LaufenderEintrag[],
  holen: (sitzungsId: string, von: number, bis: number) => Promise<ChatQuellen>,
): Quellstand {
  const [stand, setStand] = useState<Quellstand>({ quelle: null, laedt: false, fehler: null });
  const behaelter = useRef<{ aktuell: QuellVorrat | null }>({ aktuell: null });
  if (!behaelter.current.aktuell) behaelter.current.aktuell = createQuellvorrat(holen);
  const vorrat = behaelter.current.aktuell;
  useEffect(() => {
    if (!offen || !sitzungsId) return;
    const fenster = quellenFenster(eintraege);
    let gilt = true;
    void vorrat.lade(sitzungsId, fenster.von, fenster.bis).then(() => {
      if (gilt) setStand(vorrat.stand());
    });
    return () => { gilt = false; };
    // Das Fenster ergibt sich aus den Einträgen; neue Einträge ändern es, deshalb die Länge.
  }, [offen, sitzungsId, eintraege.length]);
  return stand;
}
