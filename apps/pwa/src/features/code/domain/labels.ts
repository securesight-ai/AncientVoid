/** Reine Anzeige-Labels und Fenstergröße für den Code-Viewer. */

export const WINDOW = 1500;

export function short(sha: string | null): string {
  return sha ? sha.slice(0, 8) : "—";
}

export const STATUS_TEXT: Record<"running" | "succeeded" | "failed" | "timeout" | "stopped", string> = {
  running: "läuft",
  succeeded: "erfolgreich",
  failed: "fehlgeschlagen",
  timeout: "abgebrochen (Zeit)",
  stopped: "gestoppt",
};

export const KIND_TEXT: Record<"test" | "git" | "tool", string> = {
  test: "Test",
  git: "Git",
  tool: "Werkzeug",
};
