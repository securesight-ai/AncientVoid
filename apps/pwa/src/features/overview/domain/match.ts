/** Reine Filter-/Schlüssel-Helfer (T101.26). */

export function matchesSession(
  s: {
    title?: string | null;
    project: string;
    hostId?: string | null;
    adapter: string;
    model?: string | null;
    lastActivity?: { text?: string } | null;
    focus?: { text: string } | null;
    originIntent?: string | null;
    pullRequest?: { title: string | null; number: number | null };
  },
  q: string,
): boolean {
  if (!q) return true;
  // Fokus, erster Auftrag und offener PR gehören dazu: sie stehen als Titel auf der Karte (EPIC-P128 T128.3).
  const parts = [s.title, s.focus?.text, s.originIntent, s.pullRequest?.title, s.pullRequest?.number, s.project, s.hostId, s.adapter, s.model, s.lastActivity?.text];
  const hay = parts.map((part) => part ?? "").join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

function sessionKey(hostId: string, id: string): string {
  return `${hostId}:${id}`;
}
