/** Änderungsverlauf einer Eingabe: Rückgängig und Wiederherstellen in sinnvollen Stufen.
 *
 * Der Browser kann das auch, aber nur zeichenweise — für einen Gedanken, den man umstellt,
 * ist das unbrauchbar (Nutzerfund 30.12.2026: fünf Strg+Z entfernen fünf Zeichen). Dieser
 * Stapel gruppiert nach Tipp-Pausen, Einfügen und Zeilenumbruch. Er ist bewusster
 * Gerätezustand für *diese* Seite: nichts davon wird gespeichert, der Prompt-Ring (ADR-0104)
 * ist die dauerhafte Wiedervorholung.
 *
 * Alles hier ist rein: kein DOM, keine Hooks. Die Regel steht im Test.
 */

/** So viele Stände passen in einen Eingabe-Verlauf. */
export const STAPEL_MAX = 50;
/** Kürzer als diese Pause gehört zur selben Bewegung. */
export const PAUSE_MS = 450;
/** Ab so vielen Zeichen auf einmal gilt eine Änderung als Einfügen, nicht als Tippen. */
export const EINFÜGE_SPRUNG = 3;

interface Stand {
  text: string;
  cursor: number;
}

export interface Geschichte {
  /** Ältere Stände, der nächste Rückgängig-Sprung oben. */
  zurück: readonly Stand[];
  /** Rückgängig gemachte Stände, der nächste Vorwärts-Sprung oben. */
  vorwärts: readonly Stand[];
  /** Der Stand, der gerade in der Eingabe steht. */
  aktuell: Stand;
  /** Wann der aktuelle Stand das letzte Mal geschrieben wurde. */
  zeit: number;
  /** Wohin die laufende Bewegung ging: `"+"` schreiben, `"-"` löschen, `null` am Anfang. */
  richtung: "+" | "-" | null;
}

export function geschichteNeu(text = "", cursor = 0, zeit = 0): Geschichte {
  return { zurück: [], vorwärts: [], aktuell: { text, cursor }, zeit, richtung: null };
}

/** Gehört diese Änderung zur Bewegung davor? Dann entsteht kein neuer Stand. */
function zusammengehörig(vorher: Stand, neuer: Stand, zeit: number, g: Geschichte): boolean {
  if (zeit - g.zeit >= PAUSE_MS) return false;
  if (vorher.text.includes("\n") || neuer.text.includes("\n")) return false;
  const sprung = Math.abs(neuer.text.length - vorher.text.length);
  if (sprung >= EINFÜGE_SPRUNG) return false;
  // Tippen in eine Richtung gehört zusammen; umdrehen ist eine eigene Bewegung.
  return richtungVon(vorher, neuer) === g.richtung;
}

function richtungVon(vorher: Stand, neuer: Stand): "+" | "-" {
  return neuer.text.length > vorher.text.length ? "+" : "-";
}

/** Eine Änderung anmelden. `zeit` kommt von außen, damit der Test die Pause steuern kann. */
export function notiz(g: Geschichte, text: string, cursor: number, zeit: number): Geschichte {
  if (text === g.aktuell.text) return g;
  const richtung = richtungVon(g.aktuell, { text, cursor });
  if (zusammengehörig(g.aktuell, { text, cursor }, zeit, g)) return { ...g, aktuell: { text, cursor }, zeit, richtung };
  return {
    zurück: [g.aktuell, ...g.zurück].slice(0, STAPEL_MAX),
    vorwärts: [],
    aktuell: { text, cursor },
    zeit,
    richtung,
  };
}

export interface Sprung {
  geschichte: Geschichte;
  /** Wohin die Eingabe springt, samt Cursor. */
  stand: Stand;
}

/** Ein Schritt zurück, oder null, wenn nichts mehr geht. */
export function schrittZurück(g: Geschichte): Sprung | null {
  const [ziel, ...rest] = g.zurück;
  if (!ziel) return null;
  return { geschichte: { ...g, zurück: rest, vorwärts: [g.aktuell, ...g.vorwärts].slice(0, STAPEL_MAX), aktuell: ziel }, stand: ziel };
}

/** Ein Schritt vor, oder null. */
export function schrittVor(g: Geschichte): Sprung | null {
  const [ziel, ...rest] = g.vorwärts;
  if (!ziel) return null;
  return { geschichte: { ...g, vorwärts: rest, zurück: [g.aktuell, ...g.zurück].slice(0, STAPEL_MAX), aktuell: ziel }, stand: ziel };
}

export type Richtung = "zurück" | "vor";

/** Welche Taste das Feld meint — Strg/Cmd+Z, Strg+Y oder Strg+Shift+Z; sonst keine. */
export function rückTaste(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): Richtung | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const taste = e.key.toLowerCase();
  if (taste === "z") return e.shiftKey ? "vor" : "zurück";
  if (taste === "y") return "vor";
  return null;
}
