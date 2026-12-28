/** Welche kritischen Befunde schon gemeldet sind — damit ein Neustart nicht erneut klingelt. */
import type { NetzGemeldet } from "../application/push.ts";
import type { NetzDb } from "./sqlite-netz-store.ts";

export function createSqliteGemeldet(db: NetzDb): NetzGemeldet {
  const alle = db.prepare("SELECT key, host FROM netz_gemeldet");
  const merken = db.prepare("INSERT OR REPLACE INTO netz_gemeldet (key, host, ts) VALUES (?, ?, ?)");
  const vergessen = db.prepare("DELETE FROM netz_gemeldet WHERE key = ?");
  return {
    alle: () => alle.all() as { key: string; host: string }[],
    merken: (key, host, ts) => void merken.run(key, host, ts),
    vergessen: (key) => void vergessen.run(key),
  };
}
