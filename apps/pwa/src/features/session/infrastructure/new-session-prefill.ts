/**
 * Vorbefüllung des Neue-Session-Formulars aus der Zugangskarte im Chat. Dieselben
 * Schlüssel wie features/new-session/infrastructure/prefill.ts — die Ablage ist der
 * Vertrag zwischen beiden Seiten (Features importieren einander nicht, ADR-0146).
 */
const LAST_KEY = "ancientvoid.newSession.last";
const PROMPT_KEY = "ancientvoid.newSession.prompt";

export function preselectProject(path: string): void {
  try {
    const last = (JSON.parse(localStorage.getItem(LAST_KEY) ?? "{}") ?? {}) as Record<string, unknown>;
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...last, project: path }));
  } catch {
    /* Speicher gesperrt/voll: die Vorauswahl ist Best-Effort, das Formular bleibt benutzbar. */
  }
}

export function preselectPrompt(prompt: string): void {
  try {
    localStorage.setItem(PROMPT_KEY, prompt);
  } catch {
    /* Speicher gesperrt/voll: Best-Effort, nie ein Crash. */
  }
}
