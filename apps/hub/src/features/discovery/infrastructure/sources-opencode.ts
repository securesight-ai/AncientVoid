import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import {
  DEFAULT_HOST_ID,
  type DiscoveredSession,
  type DiscoverySource,
} from "@ancientvoid/contracts";

function observed(mtimeMs: number, fallback: string): string {
  const date = new Date(mtimeMs);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function opencodeItem(
  project: string,
  nativeSessionId: string | null,
  observedAt: string,
  parentSessionId: string | null,
  status: string,
  title: string | null = null,
): DiscoveredSession {
  const unsupported = status === "unsupported-format";
  return {
    hubSessionId: null,
    project,
    adapter: "opencode",
    status,
    controlMode: "observed",
    harness: "cli",
    hostId: DEFAULT_HOST_ID,
    nativeSessionId,
    resumeVersion: unsupported ? 0 : 1,
    observedAt,
    unsupportedResume: unsupported,
    fork: false,
    parentSessionId,
    title,
  };
}

/**
 * Read-only scan of opencode's SQLite session store (ADR-0011: sessions this
 * hub did not start). A set-but-missing or unreadable store surfaces as one
 * `unsupported-format` row instead of being skipped (K9: visible, not dropped).
 */
export function scanOpencodeSessions(
  dataDir: string,
  now = new Date().toISOString(),
  projectRoots: readonly string[] = [],
): DiscoveredSession[] {
  const dbPath = join(dataDir, "opencode.db");
  if (!existsSync(dbPath)) return [opencodeItem(dataDir, "unknown:missing-db", now, null, "unsupported-format")];
  // No roots configured → no filtering (backwards compatible).
  const allowed = projectRoots.length
    ? projectRoots.map((root) => resolve(root))
    : null;
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
  } catch {
    return [opencodeItem(dataDir, "unknown:unreadable-db", now, null, "unsupported-format")];
  }
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => (row as { name: string }).name),
    );
    if (!tables.has("session")) return [opencodeItem(dataDir, "unknown:schema", now, null, "unsupported-format")];
    const columns = new Set(
      db
        .prepare("PRAGMA table_info(session)")
        .all()
        .map((row) => (row as { name: string }).name),
    );
    for (const required of ["id", "directory", "time_created", "time_updated"]) {
      if (!columns.has(required)) return [opencodeItem(dataDir, "unknown:schema", now, null, "unsupported-format")];
    }
    const parentColumn = columns.has("parent_id") ? "parent_id" : null;
    const titleColumn = columns.has("title") ? ", title" : "";
    const sql = `SELECT id, directory, time_created, time_updated${titleColumn}${parentColumn ? `, ${parentColumn} AS parentId` : ""} FROM session`;
    const rows = db.prepare(sql).all() as {
      id?: string;
      directory?: string | null;
      time_created?: number | string;
      time_updated?: number | string;
      title?: string | null;
      parentId?: string | null;
    }[];
    return rows.flatMap((row) => {
      if (!row.id) return [];
      const updated =
        typeof row.time_updated === "number"
          ? observed(row.time_updated, now)
          : typeof row.time_updated === "string"
            ? row.time_updated
            : now;
      const project = row.directory || dataDir;
      // ADR-0011/K9: sessions outside the configured project roots are other
      // people's business — hide them unless no roots are configured.
      if (allowed && !allowed.some((root) => project === root || project.startsWith(root + "/"))) return [];
      const parent = parentColumn && row.parentId ? row.parentId : null;
      // opencode names untitled sessions "New session - <ISO date>" — that says nothing.
      const title = row.title && !/^New session - /i.test(row.title) ? row.title.replace(/\s+/g, " ").trim().slice(0, 80) : null;
      return [opencodeItem(project, row.id, updated, parent, "observed", title)];
    });
  } catch {
    return [opencodeItem(dataDir, "unknown:schema", now, null, "unsupported-format")];
  } finally {
    db.close();
  }
}

export function opencodeDiscoverySource(dataDir: string, knownProjectRoots: readonly string[] = []): DiscoverySource {
  return { id: "opencode-sessions", list: async () => scanOpencodeSessions(dataDir, new Date().toISOString(), knownProjectRoots) };
}
