/** Eigene Eingaben wiederholen (Prompt-Verlauf).
 *
 * ADR-0104: der Verlauf ist **Gerätezustand** — ein Ring der eigenen gesendeten
 * Prompts je Sitzung, nicht das Protokoll. Die dauerhafte Wahrheit bleiben die
 * `user`-Ereignisse im Schwanz; dieser Ring ist die schnelle, offline funktionierende
 * Wiedervorholung (Handy wie Tastatur) und überlebt Reload, Hub-Neustart und Seite-
 * weg. Bewusst lokal: ein Hub-Ring wäre ein zweites, anderes Gedächtnis und müsste
 * pro Aktteur (Token) getrennt werden — Nutzerfund 26.11.2026: „Prompt History, auf dem
 * Handy wie auf der Tastatur“.
 *
 * Alles hier ist rein: kein DOM, kein localStorage, keine Hooks. Die Regel steht im
 * Test, die Aufbewahrung in `prompt-history-store.ts`.
 */

/** So viele Promekte merkt sich ein Gerät je Sitzung. */
export const VERLAUF_MAX = 50;

/** Blätter-Richtung am Eingabefeld. */
export type BlätterRichtung = "zurück" | "vor";

/** Der Schlüssel im lokalen Speicher — je Sitzung, damit der Verlauf einer anderen
 *  Sitzung nicht in die erste springt. */
export function verlaufSchlüssel(sessionId: string): string {
  return `ancientvoid.promptHistory.${sessionId}`;
}

/** Gespeicherter Ring lesen; kaputter oder fremder Inhalt ergibt leer, nie einen Crash. */
export function verlaufLesen(roh: string | null | undefined): string[] {
  if (!roh) return [];
  let entschlüsselt: unknown;
  try {
    entschlüsselt = JSON.parse(roh);
  } catch {
    return [];
  }
  if (!Array.isArray(entschlüsselt)) return [];
  return entschlüsselt
    .filter((e): e is string => typeof e === "string")
    .map((e) => e.trim())
    .filter((e) => e !== "")
    .slice(0, VERLAUF_MAX);
}

/** Ring als Speicherwert (neueste zuerst). */
export function verlaufSchreiben(liste: readonly string[]): string {
  return JSON.stringify(liste.slice(0, VERLAUF_MAX));
}

/** Einen gesendeten Prompt einreihen: oben anstellen, gleiche Eingabe wandert nach oben
 *  (kein Zwilling), Leeres und reiner Whitespace kommen gar nicht rein. */
export function verlaufAnhängen(bisher: readonly string[], text: string): string[] {
  const sauber = text.trim();
  if (!sauber) return [...bisher];
  return [sauber, ...bisher.filter((e) => e.trim() !== sauber)].slice(0, VERLAUF_MAX);
}

/** Darf dieser Pfeil blättern, oder gehört er der Cursor-Bewegung?
 *
 * Zurück (↑): während des Blätterns immer; sonst nur, wenn das Feld leer ist oder der
 * Cursor am Anfang steht — mitten im Text verschiebt ↑ den Cursor, das ist richtig so.
 * Vor (↓): nur während des Blätterns — sonst wäre der Cursor-Weg weg. */
export function pfeilErlaubt(richtung: BlätterRichtung, wert: string, cursor: number, index: number): boolean {
  if (index >= 0) return true;
  if (richtung === "zurück") return wert.trim() === "" || cursor <= 0;
  return false;
}

/** Ergebnis des Blätterns: was im Feld steht, wo wir stehen, und der gerettete Entwurf. */
export interface BlattErgebnis {
  index: number;
  text: string;
  entwurf: string;
}

/** Shell-mäßig blättern: `index === -1` bedeutet „der eigene, ungesendete Entwurf“.
 *  Der Entwurf wird beim ersten Zurück retten und beim Zurückkehren wieder eingesetzt. */
export function verlaufBlättern(liste: readonly string[], index: number, richtung: BlätterRichtung, entwurf: string): BlattErgebnis {
  if (liste.length === 0) return { index: -1, text: entwurf, entwurf };
  if (richtung === "zurück") {
    const ziel = index < 0 ? 0 : Math.min(index + 1, liste.length - 1);
    return { index: ziel, text: liste[ziel] ?? "", entwurf };
  }
  if (index < 0) return { index: -1, text: entwurf, entwurf };
  if (index === 0) return { index: -1, text: entwurf, entwurf: "" };
  const ziel = index - 1;
  return { index: ziel, text: liste[ziel] ?? "", entwurf };
}

/** Einzeilige Kurzform für die Liste am Handy. */
export function verlaufKurz(text: string, max = 160): string {
  const flach = text.replace(/\s+/g, " ").trim();
  return flach.length > max ? `${flach.slice(0, max - 1)}…` : flach;
}

/** Die Form, die der Schwanz für die eigene Eingabe liefert (`user` + `session.prompt`).
 *  Das Protokoll hält den Payload bewusst offen (`unknown`) — deshalb wird hier
 *  abgetastet und nicht vorausgesetzt. */
export interface PromptEreignis {
  type: string;
  payload?: unknown;
}

/** Der Prompt-Text eines Ereignisses, oder null — ohne Vertrauen in den Payload.
 *  Ein Fremder Payload (null, Zahl, andere Art) ergibt null, er wirft nicht. */
export function promptTextAusEreignis(e: PromptEreignis): string | null {
  if (e.type !== "user") return null;
  const payload = e.payload as { kind?: unknown; text?: unknown } | null | undefined;
  if (!payload || typeof payload !== "object" || payload.kind !== "session.prompt") return null;
  return typeof payload.text === "string" ? payload.text : null;
}

/** Den Ring aus dem dauerhaften Protokold aufziehen, wenn das Gerät noch nichts weiß:
 *  neue Sitzung, anderer Rechner, geleerter Speicher. Neueste zuerst, keine Zwillinge. */
export function verlaufAusEreignissen(ereignisse: readonly PromptEreignis[], max = VERLAUF_MAX): string[] {
  let ring: string[] = [];
  for (const e of ereignisse) {
    const text = promptTextAusEreignis(e);
    if (text === null) continue;
    ring = verlaufAnhängen(ring, text);
  }
  return ring.slice(0, max);
}
