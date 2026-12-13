import { verlaufAnhängen, verlaufAusEreignissen, verlaufLesen, verlaufSchreiben, verlaufSchlüssel, type PromptEreignis } from "../domain/prompt-history.ts";

/** Aufbewahrung des Prompt-Verlaufs im lokalen Speicher des Geräts.
 *
 * ADR-0104: der Ring ist Gerätezustand (wie Schriftgröße oder Filter) — deshalb hier und
 * nicht im Hub. Fehler (privater Modus, Speicher voll, verbotener Zugriff) lassen den
 * Verlauf einfach leer laufen: Wiedervorholung ist ein Komfort, keine Kernfunktion.
 */

/** Ring des Geräts für diese Sitzung lesen (neueste zuerst). */
export function leseVerlauf(sessionId: string): string[] {
  if (typeof sessionId !== "string" || sessionId === "") return [];
  try {
    return verlaufLesen(localStorage.getItem(verlaufSchlüssel(sessionId)));
  } catch {
    return [];
  }
}

/** Ring schreiben; ein Fehler ist stumm, aber ohne Schaden am bestehenden Stand.
 * Modulintern — nach außen hin nur über `verlaufErweitern` / `verlaufAuffrischen`. */
function schreibeVerlauf(sessionId: string, liste: readonly string[]): void {
  if (typeof sessionId !== "string" || sessionId === "") return;
  try {
    localStorage.setItem(verlaufSchlüssel(sessionId), verlaufSchreiben(liste));
  } catch {
    // Speicher voll oder blockiert: der Verlauf bleibt, was er war.
  }
}

/** Ring um einen gesendeten Prompt erweitern und zurückschreiben. */
export function verlaufErweitern(sessionId: string, text: string): string[] {
  const aktualisiert = verlaufAnhängen(leseVerlauf(sessionId), text);
  schreibeVerlauf(sessionId, aktualisiert);
  return aktualisiert;
}

/** Den Ring das erste Mal aus dem Protokold füllen, wenn das Gerät nichts weiß.
 *  Gibt den gefüllten Ring zurück; wenn schon etwas drin steht, bleibt es unangetastet. */
export function verlaufAuffrischen(sessionId: string, ereignisse: readonly PromptEreignis[]): string[] {
  const bestehend = leseVerlauf(sessionId);
  if (bestehend.length > 0) return bestehend;
  const aufgefrischt = verlaufAusEreignissen(ereignisse);
  if (aufgefrischt.length > 0) schreibeVerlauf(sessionId, aufgefrischt);
  return aufgefrischt;
}
