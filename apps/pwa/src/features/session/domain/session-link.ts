/** Hash routes for the same session after reload (AC-P5-5), per host (EPIC-P6).
 * `seq` hängt eine Fundstelle an: `#/sessions/<id>/seq/474` öffnet die Sitzung und
 * springt an diese Nachricht — der Weg aus der Suche und aus dem Sitzungsfilter. */
export function sessionHash(sessionId: string, hostId?: string | null, seq?: number | null): string {
  const session = `sessions/${encodeURIComponent(sessionId)}${seq !== undefined && seq !== null ? `/seq/${seq}` : ""}`;
  return hostId ? `#/hosts/${encodeURIComponent(hostId)}/${session}` : `#/${session}`;
}

/** T7.6: a line in a session's worktree — `…/code/<path>:L<line>`. */
export function codeHash(sessionId: string, path: string, line: number | null, hostId?: string | null): string {
  return `${sessionHash(sessionId, hostId)}/code/${path.split("/").map(encodeURIComponent).join("/")}${line ? `:L${line}` : ""}`;
}
