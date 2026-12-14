/** Prefill des Neusitzungsformulars von außerhalb (EPIC-P43 T43.6, Issue #171):
 * die Suche springt mit einem Projekt hierher, der Zugangshinweis knopft den
 * Anleitungsauftrag dazu. Das Formular liest beides beim Mount einmal. */
import type { NewSessionDraftPort, NewSessionLast } from "../application/ports.ts";

const LAST_KEY = "ancientvoid.newSession.last";
const PROMPT_KEY = "ancientvoid.newSession.prompt";

function readLast(): NewSessionLast {
  try {
    return (JSON.parse(localStorage.getItem(LAST_KEY) ?? "{}") ?? {}) as NewSessionLast;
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

/** Merkung und ungesendeter Auftrag des Formulars (T8.4). */
export function createNewSessionDrafts(): NewSessionDraftPort {
  return {
    readLast,
    writeLast: (last) => localStorage.setItem(LAST_KEY, JSON.stringify(last)),
    readPrompt: () => localStorage.getItem(PROMPT_KEY) ?? "",
    writePrompt: (prompt) => {
      if (prompt) localStorage.setItem(PROMPT_KEY, prompt);
      else localStorage.removeItem(PROMPT_KEY);
    },
  };
}
