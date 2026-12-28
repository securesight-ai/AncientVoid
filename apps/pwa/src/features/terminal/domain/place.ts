/** EPIC-P128 T128.4: Wo die Shell steht. Titel und OSC 7 kommen aus der Ausgabe, sind also fremder Text. */

const MAX = 120;
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

export function cleanPlace(raw: string): string {
  const text = raw.replace(INVISIBLE, "").trim();
  return text.length > MAX ? `…${text.slice(1 - MAX)}` : text;
}

/** OSC 7 meldet `file://host/pfad`. Ergibt `host:/pfad`, bei anderem Inhalt null. */
export function placeFromOsc7(data: string): string | null {
  const match = /^file:\/\/([^/]*)(\/.*)$/.exec(data);
  if (!match) return null;
  let path = match[2]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    // unvollständige Kodierung: Rohtext zeigen
  }
  return cleanPlace(match[1] ? `${match[1]}:${path}` : path);
}
