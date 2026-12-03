/** Prefill des Neusitzungsformulars von außerhalb (EPIC-P43 T43.6, Issue #171):
 * die Suche springt mit einem Projekt hierher, der Zugangshinweis knopft den
 * Anleitungsauftrag dazu. Das Formular liest beides beim Mount einmal. */
import type { LoopSpec } from "@ancientvoid/contracts";

export const LAST_KEY = "ancientvoid.newSession.last";
export const PROMPT_KEY = "ancientvoid.newSession.prompt";

export function readLast(): { host?: string | null; adapter?: string; project?: string; loop?: LoopSpec | null } {
  try {
    return (JSON.parse(localStorage.getItem(LAST_KEY) ?? "{}") ?? {}) as { host?: string | null; adapter?: string; project?: string; loop?: LoopSpec | null };
  } catch {
    return {};
  }
}

/** Die Schnellsuche springt mit einem Projekt in „Neue Session“ — über dieselbe Merkung. */
export function preselectProject(path: string): void {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...readLast(), project: path }));
  } catch {
    /* Speicher gesperrt/voll: die Vorauswahl ist Best-Effort, das Formular bleibt benutzbar. */
  }
}

/** Der Anleitungsknopf des Zugangshinweises: vorbefullter Auftrag, keine stille
 * Warteschlange — der Start bleibt ein bewusster Klick aufs Formular. */
export function preselectPrompt(prompt: string): void {
  try {
    localStorage.setItem(PROMPT_KEY, prompt);
  } catch {
    /* Speicher gesperrt/voll: wie beim Share-Inbox — Best-Effort, nie ein Crash. */
  }
}
