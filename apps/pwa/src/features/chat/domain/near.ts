/**
 * Fragt der Mensch nach etwas in seiner Nähe? Dann bietet der Chat den Standort an (ADR-0193). Lieber einmal zu wenig: Ein
 * Angebot an der falschen Stelle nervt, und auf eine Nähe-Frage ohne Standort bittet auch die KI darum.
 */
const NEAR = /(?:in|aus) (?:der|meiner|unserer) (?:nähe|umgebung|gegend)|um die ecke|im umkreis|hier (?:in der nähe|gerade offen)|zu fu(?:ß|ss) (?:erreich|von hier|weit)|fußläufig|fussläufig|von hier|wo bin ich|near (?:me|by|here)|nearby|around here|close to me|walking distance/iu;

const PLACES = "döner|kebab|pizza|pizzeria|burger|sushi|imbiss|restaurants?|lokale?|café|cafe|kaffee|frühstück|brunch|eisdiele|eis|bäcker|bäckerei|bar|kneipe|biergarten|club|supermarkt|kiosk|späti|drogerie|apotheke|arzt|hausarzt|zahnarzt|notaufnahme|krankenhaus|geldautomat|bank|tankstelle|ladesäule|parkplatz|parkhaus|toilette|wc|spielplatz|park|schwimmbad|fitnessstudio|museum|kino|hotel|friseur|post|packstation|bahnhof|baumarkt|bakery|coffee|pharmacy|supermarket|atm|gas station|playground";
const PLACE = new RegExp(`(?<![\\p{L}])(?:${PLACES})(?![\\p{L}])`, "iu");
/** Macht aus dem Wort „Döner“ (auch ein Rezept) die Suche nach einem Laden. */
const SEARCH = /(?<!\p{L})(?:wo|welche[rs]?|hier|nächste[rsn]?|beste[rsn]?|geilste[rsn]?|leckerste[rsn]?|günstigste[rsn]?|gute[rsn]?|offen|geöffnet|der stadt|empfiehl|empfehlung(?:en)?|where|nearest|closest|best|open now)(?!\p{L})/iu;
/** „in Köln“: Der Ort steht schon da. */
const NAMED = /(?<!\p{L})(?:in|bei|nahe)\s+(?!der|dem|meiner|unserer|einem|einer|deutschland|nähe)\p{Lu}\p{L}{2,}/u;

export function asksNearby(draft: string): boolean {
  if (NEAR.test(draft)) return true;
  return PLACE.test(draft) && SEARCH.test(draft) && !NAMED.test(draft);
}
