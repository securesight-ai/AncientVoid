/**
 * EPIC-P95 (AC-P95-10, ADR-0178): der letzte Kontingentstand je Adapter überlebt einen Hub-Neustart. Nach dem Start
 * zeigt die Statusseite ihn mit seinem Alter („alt, seit …“), statt aus der leeren Tabelle „noch keine Messung“ zu
 * lesen. Eine kleine JSON-Datei im Datenordner, keine Tabelle: Es gibt je Adapter genau einen Stand, und eine
 * kaputte Datei kostet nur die Anzeige bis zur nächsten Meldung.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { UsageQuota } from "@ancientvoid/contracts";
import { z } from "zod";
import type { AdapterUsageSnapshot, UsageSnapshotStore } from "../application/session-queries.ts";

const Datei = z.record(z.string(), z.object({ quota: UsageQuota, observedAt: z.string().min(1) }));

export function createUsageSnapshotFile(path: string, log: (msg: string) => void = () => undefined): UsageSnapshotStore {
  return {
    load() {
      let raw: string;
      try {
        raw = readFileSync(path, "utf8");
      } catch {
        return new Map(); // noch nie gespeichert
      }
      const parsed = Datei.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
      if (!parsed.success) {
        log(`Kontingent-Stand in ${path} nicht lesbar; er wird mit der nächsten Meldung neu geschrieben`);
        return new Map();
      }
      return new Map(Object.entries(parsed.data));
    },
    save(all: ReadonlyMap<string, AdapterUsageSnapshot>) {
      try {
        const tmp = `${path}.tmp`;
        writeFileSync(tmp, `${JSON.stringify(Object.fromEntries(all))}\n`, { mode: 0o600 });
        renameSync(tmp, path);
      } catch (err) {
        log(`Kontingent-Stand nicht gespeichert: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}
