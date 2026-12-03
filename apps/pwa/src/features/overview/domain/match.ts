/** Reine Filter-/Schlüssel-Helfer (T101.26). */

export function matchesSession(
  s: {
    title?: string | null;
    project: string;
    hostId?: string | null;
    adapter: string;
    model?: string | null;
    lastActivity?: { text?: string } | null;
  },
  q: string,
): boolean {
  if (!q) return true;
  const hay = `${s.title ?? ""} ${s.project} ${s.hostId ?? ""} ${s.adapter} ${s.model ?? ""} ${s.lastActivity?.text ?? ""}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

export function sessionKey(hostId: string, id: string): string {
  return `${hostId}:${id}`;
}
