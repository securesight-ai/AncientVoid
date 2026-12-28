import { describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

/**
 * BUG-0400: Lehnt `runner.reapOrphans` beim Start ab, löste `recoverAll()` still mit `reaped: []` auf —
 * der Aufrufer protokollierte „recovery finished … reaped: 0", obwohl Arbeiter ohne Halter liefen.
 */
describe("recoverAll meldet einen fehlgeschlagenen Waisen-Räumlauf (BUG-0400)", () => {
  it("reapOrphans lehnt ab: Warnung mit dem Fehler, Ergebnis bleibt reaped: []", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-reapfail-"));
    const runner = new ProcessRunner();
    const reapOrphans = vi.spyOn(runner, "reapOrphans").mockRejectedValue(new Error("reap: operation not permitted"));
    const lines: { level: string; msg: string; fields?: Record<string, unknown> }[] = [];
    const record = (level: string) => (msg: string, fields?: Record<string, unknown>) => void lines.push({ level, msg, ...(fields ? { fields } : {}) });
    const logger = { debug: record("debug"), info: record("info"), warn: record("warn"), error: record("error"), child: () => logger };
    const db = new HubDatabase(join(dir, "hub.db"));
    const sessions = createSessionManager({
      db,
      events: new EventStore(dir),
      adapters: new AdapterRegistry(),
      workers: runner,
      observability: { logger },
    });
    try {
      const result = await sessions.recoverAll();
      expect(reapOrphans).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ recovered: 0, failed: 0, reaped: [], uncontrolled: 0, pending: 0 });
      expect(lines).toContainEqual({ level: "warn", msg: "orphan reap failed", fields: { err: "reap: operation not permitted" } });
    } finally {
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
