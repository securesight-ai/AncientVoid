/** Schmale Session-Sicht für die Dateiquelle — keine Overview-Imports. */
export interface SessionSource {
  id: string;
  title?: string | null;
  project: string;
  archived?: boolean;
  hostId?: string;
  updatedAt: string;
  lastActivity?: { text: string; type: string; at: string } | null;
  worktree?: { path: string; branch: string };
}

export type SourceKindFilter = "all" | "sessions" | "projects";

export type FocusedSource = { id: string; label: string; hostId?: string | null };

export type SourceRoot =
  | { kind: "session"; id: string; label: string; hostId?: string | null }
  | { kind: "project"; path: string; label: string; hostId?: string | null };

export function sourceRootKey(root: SourceRoot): string {
  return `${root.hostId ? `${root.hostId}|` : ""}${root.kind === "session" ? `s:${root.id}` : `p:${root.path}`}`;
}

function activityAt(session: SessionSource): string {
  return session.lastActivity?.at ?? session.updatedAt;
}

/** Nicht archiviert, neueste Aktivität zuerst — der aktuelle Worktree steht oben. */
export function activeSessionSources(sessions: readonly SessionSource[]): SessionSource[] {
  return sessions
    .filter((session) => session.archived !== true)
    .slice()
    .sort((a, b) => {
      const x = activityAt(a);
      const y = activityAt(b);
      return x < y ? 1 : x > y ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

export function sessionSourceLabel(session: SessionSource, prefix: string): string {
  const name = session.title?.trim() || session.id.slice(0, 8);
  const branch = session.worktree?.branch?.trim();
  return branch ? `${prefix}: ${name} · ${branch}` : `${prefix}: ${name}`;
}

function haystack(root: SourceRoot): string {
  const id = root.kind === "session" ? root.id : root.path;
  return `${root.label} ${id}`.toLowerCase();
}

export function filterSourceRoots(
  roots: readonly SourceRoot[],
  query: string,
  kind: SourceKindFilter,
): SourceRoot[] {
  const q = query.trim().toLowerCase();
  return roots.filter((root) => {
    if (kind === "sessions" && root.kind !== "session") return false;
    if (kind === "projects" && root.kind !== "project") return false;
    if (!q) return true;
    return haystack(root).includes(q);
  });
}

export function collectSourceRoots(
  sessions: readonly SessionSource[],
  focused: FocusedSource | null,
  projects: readonly { name: string; path: string; hostId?: string; hostLabel?: string }[],
  labels: { session: string; project: string; other: string },
  hostOf: (id?: string | null) => string | undefined,
): SourceRoot[] {
  const list: SourceRoot[] = [];
  const seen = new Set<string>();
  for (const s of activeSessionSources(sessions)) {
    const host = hostOf(s.hostId);
    const root: SourceRoot = {
      kind: "session",
      id: s.id,
      label: `${sessionSourceLabel(s, labels.session)}${host ? ` (${labels.other})` : ""}`,
      ...(host ? { hostId: host } : {}),
    };
    list.push(root);
    seen.add(sourceRootKey(root));
  }
  if (focused) {
    const host = hostOf(focused.hostId);
    const root: SourceRoot = {
      kind: "session",
      id: focused.id,
      label: `${labels.session}: ${focused.label}${host ? ` (${labels.other})` : ""}`,
      ...(host ? { hostId: host } : {}),
    };
    if (!seen.has(sourceRootKey(root))) list.unshift(root);
  }
  for (const p of projects) {
    list.push({
      kind: "project",
      path: p.path,
      label: `${labels.project}: ${p.name}${p.hostLabel ? ` (${p.hostLabel})` : ""}`,
      ...(p.hostId ? { hostId: p.hostId } : {}),
    });
  }
  return list;
}
