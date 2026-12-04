import type { Check } from "./github.ts";

/**
 * BUG-0338: derselbe begründete Block erneut → nicht noch einmal „reparieren“.
 * REPAIR-Anhänge und Whitespace zählen nicht als neuer Grund.
 */
export function sameBlockReason(previous: string, next: string): boolean {
  const norm = (s: string): string =>
    s
      .replace(/\s*·\s*REPAIR-\d+[\s\S]*$/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .slice(0, 160);
  const a = norm(previous);
  const b = norm(next);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/** Nummer des Actions-Laufs hinter einem Check; ohne sie gibt es weder Protokoll noch Neuanstoß. */
export const runId = (check: Check): string | undefined => /\/actions\/runs\/(\d+)/.exec(check.url ?? "")?.[1];
/** Check-Run-ID aus der Job-Seite (GitHub: Job-ID = Check-Run-ID) — der Schlüssel für Annotationen. */
export const checkRunId = (check: Check): string | undefined => /\/actions\/runs\/\d+\/job\/(\d+)/.exec(check.url ?? "")?.[1];

/**
 * Fehlerbild aus den Annotationen eines Checks. Seit ci.yml setzt jeder rote Guard eine
 * `::error::`-Zeile — GitHub speichert sie strukturiert, und sie benennt den Fehler in einer
 * Zeile statt in 9.000 Zeilen Test-Output. Die generische Abschlusszeile taucht nur auf,
 * wenn sonst nichts da ist; dann weiß der Agent immerhin, dass das Workflow-Layout alt ist.
 */
export function annotationsToText(raw: string, name: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "";
  }
  if (!Array.isArray(parsed)) return "";
  const messages = parsed.flatMap((a) => {
    const level = (a as { annotation_level?: unknown })?.annotation_level;
    const message = (a as { message?: unknown })?.message;
    return level === "failure" && typeof message === "string" ? [message.trim()] : [];
  });
  const named = messages.filter((m) => !/^Process completed with exit code \d+\.?$/.test(m));
  if (named.length === 0) return "";
  return `${name}:\n${[...new Set(named)].map((m) => `- ${m}`).join("\n")}\n`;
}
