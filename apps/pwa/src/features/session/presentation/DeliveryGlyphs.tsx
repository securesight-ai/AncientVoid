/** Symbole der Zustellwahl (ADR-0085, Nachtrag 18.11.): Linienzeichen statt Emoji —
 *  das Emoji ⏳/⚡ wurde geräteabhängig farbig und wirkte neben dem Formknopf wie ein
 *  Rest aus Chat-Apps. Linienbreite und Strichenden folgen dem Zeichen-Idiom des
 *  Composers (siehe features/composer/Composer.tsx). */
const CHOICE_GLYPH = {
  viewBox: "0 0 24 24",
  width: 18,
  height: 18,
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 1.8,
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": true,
} as const;

/** Warte-Zeit: die Meldung geht am Zugende raus. Uhrlinien (Kreis + Zeiger) sind bei 16 px
 *  eindeutiger als eine Sanduhr — die gefuellte Sanduhr las sich im Screenshot wie ein Pokal. */
export function WaitGlyph() {
  return (
    <svg {...CHOICE_GLYPH}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.3V12l3.3 2" />
    </svg>
  );
}

/** Blitz: die Meldung lenkt jetzt in den laufenden Zug. */
export function BoltGlyph() {
  return (
    <svg {...CHOICE_GLYPH}>
      <path d="M13 3 6.5 13h4L9.5 21 17 10.5h-4.2L13 3Z" />
    </svg>
  );
}
