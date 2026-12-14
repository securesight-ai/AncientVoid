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

/** EPIC-P48: eine Datei der Session im Datei-Tab des Chat-Fensters — `…/datei/<path>`. */
export function fileHash(sessionId: string, path: string, hostId?: string | null): string {
  return `${sessionHash(sessionId, hostId)}/datei/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Dasselbe innerhalb der Session — `…/anhang/<id>`; Zurueck fuehrt zurueck in die Session. */
export function sessionAttachmentHash(sessionId: string, attachmentId: string, hostId?: string | null): string {
  return `${sessionHash(sessionId, hostId)}/anhang/${encodeURIComponent(attachmentId)}`;
}

export interface CodeTarget {
  path: string;
  line: number | null;
}
