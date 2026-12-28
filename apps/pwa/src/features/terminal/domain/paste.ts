/**
 * EPIC-P128 T128.5: Einfügen ins Terminal prüfen, bevor etwas die Shell erreicht.
 *
 * Eine Zeile ohne Umbruch führt nichts aus und geht direkt hinein. Mehrere Zeilen
 * zeigt erst ein Dialog. Steuerzeichen fallen weg: ein eingebettetes Ende der
 * Einfügeklammer (`ESC [201~`) ließe sonst den Rest als getippte Befehle gelten.
 */

/** Darüber gehört der Text in eine Datei, nicht in eine Eingabezeile. */
export const PASTE_MAX_CHARS = 100_000;

// Alles aus C0/C1 außer Tab und Zeilenumbruch, dazu unsichtbare Richtungszeichen (sie verdrehen die Anzeige).
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Vereinheitlicht Umbrüche, entfernt Steuerzeichen und das abschließende Enter. */
export function cleanPaste(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(UNSAFE, "").replace(/\n+$/, "");
}

export function lineCount(text: string): number {
  return text === "" ? 0 : text.split("\n").length;
}

/**
 * True, wenn getippte Daten in Wahrheit eingefügt sind: Handy-Tastaturen schreiben ihre
 * Zwischenablage ohne `paste`-Ereignis. Ein einzelnes Enter am Ende bleibt Tippen.
 */
export function isUnbracketedBlock(data: string): boolean {
  return !data.startsWith("\u001b") && /[\r\n][^\r\n]/.test(data);
}
