import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_HOST_ID,
  type DiscoveredSession,
  type DiscoverySource,
} from "@ancientvoid/contracts";

function observed(mtimeMs: number, fallback: string): string {
  const date = new Date(mtimeMs);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function cursorItem(
  project: string,
  nativeSessionId: string | null,
  observedAt: string,
  parentSessionId: string | null,
  status: string,
): DiscoveredSession {
  const unsupported = status === "unsupported-format";
  return {
    hubSessionId: null,
    project,
    adapter: "cursor-clip",
    status,
    controlMode: "observed",
    harness: "ide",
    hostId: DEFAULT_HOST_ID,
    nativeSessionId,
    resumeVersion: unsupported ? 0 : 1,
    observedAt,
    unsupportedResume: unsupported,
    fork: false,
    parentSessionId,
  };
}

function workspaceFolder(userDir: string, workspaceId: string): string {
  const meta = join(userDir, "workspaceStorage", workspaceId, "workspace.json");
  if (!existsSync(meta)) return workspaceId;
  try {
    const parsed = JSON.parse(readFileSync(meta, "utf8")) as { folder?: string };
    if (typeof parsed.folder === "string" && parsed.folder.startsWith("file:")) return fileURLToPath(parsed.folder);
  } catch {
    return workspaceId;
  }
  return workspaceId;
}

export function scanCursorComposers(userDir: string, now = new Date().toISOString()): DiscoveredSession[] {
  const dbPath = join(userDir, "globalStorage", "state.vscdb");
  if (!existsSync(dbPath)) return [];
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
  } catch {
    return [cursorItem(userDir, "unknown:unreadable-db", now, null, "unsupported-format")];
  }
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => (row as { name: string }).name),
    );
    if (!tables.has("composerHeaders")) return [cursorItem(userDir, "unknown:schema", now, null, "unsupported-format")];
    const columns = new Set(
      db
        .prepare("PRAGMA table_info(composerHeaders)")
        .all()
        .map((row) => (row as { name: string }).name),
    );
    for (const required of ["composerId", "workspaceId", "lastUpdatedAt", "isSubagent"]) {
      if (!columns.has(required)) return [cursorItem(userDir, "unknown:schema", now, null, "unsupported-format")];
    }
    const parentColumn = ["parentComposerId", "parentId"].find((name) => columns.has(name));
    const sql = `SELECT composerId, workspaceId, lastUpdatedAt, isSubagent${parentColumn ? `, ${parentColumn} AS parentId` : ""} FROM composerHeaders`;
    const rows = db.prepare(sql).all() as {
      composerId?: string;
      workspaceId?: string;
      lastUpdatedAt?: number | string;
      isSubagent?: number;
      parentId?: string | null;
    }[];
    return rows.flatMap((row) => {
      if (!row.composerId) return [];
      const updated =
        typeof row.lastUpdatedAt === "number"
          ? observed(row.lastUpdatedAt, now)
          : typeof row.lastUpdatedAt === "string"
            ? row.lastUpdatedAt
            : now;
      const project = row.workspaceId ? workspaceFolder(userDir, row.workspaceId) : userDir;
      const parent = parentColumn && row.parentId ? row.parentId : null;
      return [cursorItem(project, row.composerId, updated, parent, row.isSubagent ? "subagent" : "observed")];
    });
  } catch {
    return [cursorItem(userDir, "unknown:schema", now, null, "unsupported-format")];
  } finally {
    db.close();
  }
}

export function cursorDiscoverySource(userDir: string): DiscoverySource {
  return { id: "cursor-composers", list: async () => scanCursorComposers(userDir) };
}
