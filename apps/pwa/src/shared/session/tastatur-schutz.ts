// BUG-0445 (bugs/bug-0445-fold-innen-tastatur-schliesst-sich.md): Die Viewport-Meta
// traegt `interactive-widget=resizes-content` (ADR-0087, fuer das Terminal gewaellt).
// Faehrt die Bildschirmtastatur auf, schrumpft dadurch der LAYOUT-Viewport — am
// Innendisplay eines aufgeklappten Fold von 827 auf 458 px. Der Umbau kostet die
// Steuerung ihre Hoehenangabe, sie wird weggeklappt, das Chatfeld verschwindet unter
// dem Finger, Chrome entzieht den Fokus und die Tastatur faellt sofort wieder zu.
//
// Der Beleg liegt im Geraete-Log: `FOCUS IN TEXTAREA.composer-input` ->
// `window-resize hoehe=458` -> `FOCUS OUT … -> BODY` -> `ENTFERNT: Container mit
// .composer-input <- DIV.dock-actions < DIV.dock-stack`, achtmal hintereinander.
//
// Der Zeitstempel liegt deshalb MODULWEIT und nicht in der Komponente: Zwischen dem
// Tipp und dem Umbau vergehen 4 ms, da hat ein Klick auf das Feld die Komponente
// noch nicht reagieren lassen.
const FELD_SCHUTZ_MS = 3000;

let letzterFeldFokus = 0;

/** Merkt sich, dass soeben ein Eingabefeld den Fokus bekommen hat. */
export function merkeFeldFokus(zeit = Date.now()): void {
  letzterFeldFokus = zeit;
}

/** True, solange ein Eingabefeld den Fokus hat oder ihn vor kurzem hatte. */
export function tastaturLaeuft(zeit = Date.now()): boolean {
  return letzterFeldFokus > 0 && zeit - letzterFeldFokus < FELD_SCHUTZ_MS;
}

/** Fuer Tests: zuruecksetzen. */
export function feldFokusVergessen(): void {
  letzterFeldFokus = 0;
}

const FELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** True, wenn ein Element (oder sein Kind) ein Eingabefeld ist. Modulintern: nur der
 * Anker unten fragt danach (knip meldet sonst einen ungenutzten Export). */
function istEingabefeld(ziel: EventTarget | null): boolean {
  if (!(ziel instanceof HTMLElement)) return false;
  return ziel.matches(FELD_SELECTOR) || !!ziel.closest(FELD_SELECTOR);
}

// Warum NICHT nur `focusin` (zweiter Geraete-Lauf 08:15:35–08:16:07, Akte BUG-0445):
// Laeuft die Tastatur schon und hat das Feld den Fokus KEEP, dann feuert ein weiterer
// Tipp auf dasselbe Feld KEIN `focusin` — der Schutz ist nach 3 s abgelaufen, der
// Layout-Umbau kommt und reißt den Baum weg:
//   08:16:05.152  pointerdown auf TEXTAREA.composer-input   (kein FOCUS IN!)
//   08:16:05.324  window-resize hoehe=458
//   08:16:05.339  FOCUS OUT TEXTAREA.composer-input -> BODY
//   08:16:05.343  ENTFERNT: Container mit .composer-input  <-  Ziel DIV#app
// `pointerdown` liegt im Log 172 ms VOR dem Resize und deckt damit beide Faelle ab:
// frisches Feld (Tipp -> Fokus) und bereits fokussiertes Feld (nur noch Tipp).
const ANKER = ["focusin", "pointerdown"] as const;

/** Verdrahtet den Schutz einmalig fuer die ganze App (Aufruf in app/main.tsx). */
export function installiereTastaturSchutz(): void {
  const gemerkt = (ev: Event) => {
    if (istEingabefeld(ev.target)) merkeFeldFokus();
  };
  for (const typ of ANKER) document.addEventListener(typ, gemerkt, true);
}