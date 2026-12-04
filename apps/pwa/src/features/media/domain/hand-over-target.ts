/**
 * Wohin die Analyse ein Ergebnis übergibt. Die Adressen entsprechen `pageHash("new")`
 * und `sessionHash(…)` in `app/route.ts`; ein Feature importiert nie aus `app/`
 * (ADR-0146), deshalb stehen sie hier.
 */
export const NEW_SESSION_HASH = "#/neu";

export function sessionHash(sessionId: string): string {
  return `#/sessions/${encodeURIComponent(sessionId)}`;
}

/** Eine Session als Ziel der Übergabe: der Ausschnitt der Sessionliste, den die Analyse liest. */
export interface HandOverTarget {
  id: string;
  title?: string | null;
  project: string;
  adapter: string;
  hostId?: string;
}
