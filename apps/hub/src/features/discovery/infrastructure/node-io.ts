/**
 * EPIC-P112 T112.39 — hier und nur hier spricht discovery mit
 * node:fs und node:sqlite (Spiegel + Scan-Helfer hinter Ports).
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { DiscoveryIo, OpenCodePartRow, OpenCodeSessionRow } from "../application/ports.ts";

export function createNodeDiscoveryIo(): DiscoveryIo {
  return {
    pathExists: (path) => existsSync(path),
    readOpenCode: (dbPath, nativeId, sinceMs) => {
      if (!existsSync(dbPath)) return null;
      let db: DatabaseSync;
      try {
        db = new DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
      } catch {
        return null;
      }
      try {
        const session = db
          .prepare("SELECT title, directory, time_created, time_updated FROM session WHERE id = ?")
          .get(nativeId) as OpenCodeSessionRow | undefined;
        if (!session) return null;
        const rows = db
          .prepare(
            `SELECT p.time_created AS time_created, p.data AS data, m.data AS mdata
             FROM part p JOIN message m ON p.message_id = m.id
             WHERE p.session_id = ? AND p.time_created > ?
             ORDER BY p.time_created, p.id`,
          )
          .all(nativeId, sinceMs) as unknown as OpenCodePartRow[];
        return { session, rows };
      } catch {
        return null;
      } finally {
        db.close();
      }
    },
  };
}
