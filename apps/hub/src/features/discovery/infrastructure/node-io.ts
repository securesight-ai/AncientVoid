/**
 * EPIC-P112 T112.39 — hier und nur hier spricht discovery mit
 * node:fs und node:sqlite (Spiegel + Scan-Helfer hinter Ports).
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { DiscoveryIo, DiscoverySqliteDb } from "../application/ports.ts";

export function createNodeDiscoveryIo(): DiscoveryIo {
  return {
    pathExists: (path) => existsSync(path),
    openReadonlySqlite: (dbPath): DiscoverySqliteDb | null => {
      if (!existsSync(dbPath)) return null;
      try {
        return new DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
      } catch {
        return null;
      }
    },
  };
}
