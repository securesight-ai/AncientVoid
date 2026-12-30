import { useEffect, useState } from "preact/hooks";

/**
 * Dieselbe Grenze wie `68-chat.css @media (max-width: 639px)`: ab hier ist in der Eingabezeile
 * nachweislich kein Platz für ein fünftes Bedienelement (auf 390 px: 3 px frei), und eine zweite
 * Zeile raubt dem Verlauf Leseraum. Der Chat entscheidet darum selbst, wo die Denkstufe steht.
 *
 * Eigene Datei, kein Griff nach `app/use-media.ts`: Features importieren nicht aus `app/`
 * (Architekturregel `features-nicht-in-app`).
 */
const SCHMAL = "(max-width: 639px)";

export function useSchmal(): boolean {
  const [schmal, setSchmal] = useState(() => matchMedia(SCHMAL).matches);
  useEffect(() => {
    const flaeche = matchMedia(SCHMAL);
    const beiWechsel = (): void => setSchmal(flaeche.matches);
    flaeche.addEventListener("change", beiWechsel);
    return () => flaeche.removeEventListener("change", beiWechsel);
  }, []);
  return schmal;
}
