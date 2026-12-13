import type { FilesRoot } from "./files-model.ts";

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

function haystack(root: FilesRoot): string {
  const id = root.kind === "session" ? root.id : root.path;
  return `${root.label} ${id}`.toLowerCase();
}

export function filterSourceRoots(
  roots: readonly FilesRoot[],
  query: string,
  kind: SourceKindFilter,
): FilesRoot[] {
  const q = query.trim().toLowerCase();
  return roots.filter((root) => {
    if (kind === "sessions" && root.kind !== "session") return false;
    if (kind === "projects" && root.kind !== "project") return false;
    if (!q) return true;
    return haystack(root).includes(q);
  });
}
