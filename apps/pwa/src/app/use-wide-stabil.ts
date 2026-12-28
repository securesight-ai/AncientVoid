import { useEffect, useState } from "preact/hooks";

import { tastaturLaeuft } from "../shared/session/tastatur-schutz.ts";

import { useMedia } from "./use-media.ts";

// BUG-0445 (bugs/bug-0445-fold-innen-tastatur-schliesst-sich.md): Die Viewport-Meta
// traegt `interactive-widget=resizes-content` (ADR-0087). Faehrt die Bildschirmtastatur
// auf, schrumpft dadurch der LAYOUT-Viewport — am Innendisplay eines aufgeklappten
// Galaxy Z Fold 7 von 827 auf 458 px (belegt: Geraete-Log 08:11:47, zweiter Lauf auf
// 502 px). Eine Media-Query mit `min-height` kippt dann: `WIDE` verliert
// `(min-height: 521px)`, `wide` wird false und `Main` rendert statt des breiten den
// schmalen Baum. Der ganze Zweig unter `#app` wird gerissen und neu aufgebaut — der
// Fokus geht verloren, die Tastatur faellt sofort wieder zu.
//
// Geraete-Beleg der Kette (8 von 8 Laeufen identisch):
//   FOCUS IN TEXTAREA.composer-input
//   window-resize hoehe=458
//   FOCUS OUT TEXTAREA.composer-input -> BODY
//   ENTFERNT: Container mit .composer-input  <-  Ziel DIV#app
//   window-resize hoehe=827            (Tastatur ist schon zu)
//
// Deshalb kippt diese Ansicht hier nur, wenn KEINE Bildschirmtastatur laeuft. Echtes
// Rotieren oder Zuklappen (ohne Tastatur) wirkt sofort; die Tastatur allein baut das
// Layout nicht um. Das 3-s-Fenster kommt aus tastatur-schutz.ts.
/** Ab 700 px teilen sich PC und Tablet den Kachel-Arbeitsplatz (dabe85d5) — aber nur
 * bei nutzbarer Höhe: im Handy-Querformat (≤ 520 px, BUG-0053) bleibt das Mobil-Layout
 * mit seiner Verdichtung, sonst frisst der Kachelkopf den Verlauf auf.
 * Die Navigation (Dock.tsx) fragt dieselbe Grenze ab: ihre Regeln links gelten nur im
 * `.split-list`-Rahmen, den es erst ab 700 × 521 gibt (BUG-0409). */
export const WIDE = "(min-width: 700px) and (min-height: 521px)";

export function useWideStabil(query: string): boolean {
  const roh = useMedia(query);
  const [stabil, setStabil] = useState(roh);
  useEffect(() => {
    if (!roh && tastaturLaeuft()) return;
    setStabil(roh);
  }, [roh]);
  return stabil;
}