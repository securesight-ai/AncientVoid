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
  // Eine volle Galerie darf weder die Eingabe noch die Navigation nach erfolgreichem Start blockieren.
  function write(key: string, value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      console.warn("new-session: storage unavailable");
    }
  }
  return {
    readLast: takePick,
    writeLast: (last) => write(LAST_KEY, JSON.stringify(last)),
    readPrompt: () => {
      try { return localStorage.getItem(PROMPT_KEY) ?? ""; }
      catch { return ""; }
    },
    writePrompt: (prompt) => write(PROMPT_KEY, prompt),
  };
}

const PICK = "ancientvoid.newSession.pick";

export function preselectHarness(adapter: string, model: string, effort: string) {
  sessionStorage.setItem(PICK, JSON.stringify({ adapter, model, effort }));
}

function takePick(): NewSessionLast {
  const last = readLast();
  try {
    const raw = sessionStorage.getItem(PICK);
    if (!raw) return last;
    sessionStorage.removeItem(PICK);
    const { adapter, model, effort } = JSON.parse(raw);
    if (typeof adapter !== "string" || typeof model !== "string" || typeof effort !== "string") return last;
    return { ...last, host: null, loop: null, adapter, pick: { model, effort } };
  } catch {
    return last;
  }
}
