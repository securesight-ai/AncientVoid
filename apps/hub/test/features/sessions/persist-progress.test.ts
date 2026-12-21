import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAdapter } from "@ancientvoid/adapter-dummy";
import type { SessionRecord } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { SessionsDb } from "../../../src/features/sessions/application/ports.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SqliteSessionRepository } from "../../../src/features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSessionManager } from "../../support/session-manager.ts";

/** SQLite: 2 = FULL (jeder Commit wartet auf die Platte), 1 = NORMAL. */
const FULL = 2;

/** Merkt sich je Schreibzugriff auf `sessions`, wie hart er gesichert wurde. */
function beobachtet(db: HubDatabase): { db: SessionsDb; stufen: number[] } {
  const stufen: number[] = [];
  return {
    stufen,
    db: {
      prepare(sql: string) {
        const statement = db.prepare(sql);
        if (!/INSERT INTO sessions/.test(sql)) return statement as ReturnType<SessionsDb["prepare"]>;
        return {
          run: (...params: unknown[]) => {
            stufen.push(stufe(db));
            return statement.run(...(params as never[]));
          },
          get: (...params: unknown[]) => statement.get(...(params as never[])),
          all: (...params: unknown[]) => statement.all(...(params as never[])),
        };
      },
    },
  };
}
const stufe = (db: HubDatabase): number => (db.prepare("PRAGMA synchronous").get() as { synchronous: number }).synchronous;

const aufraeumen: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const fn of aufraeumen.splice(0).reverse()) await fn();
});

async function rig(uhr: () => number) {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-progress-"));
  const db = new HubDatabase(":memory:");
  const { db: zaehler, stufen } = beobachtet(db);
  const adapters = new AdapterRegistry();
  adapters.register("dummy", createAdapter, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
  const repo = new SqliteSessionRepository(zaehler, uhr);
  const sessions = createSessionManager({ db, events: new EventStore(dir), adapters, workers: new ProcessRunner(), repo });
  aufraeumen.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }), () => sessions.shutdown());
  return { db, repo, stufen, sessions, dir };
}

describe("Fortschritt einer Session sichern (BUG-0430)", () => {
  it("wartet bei einem Ereignisstrom höchstens einmal je 100 ms auf die Platte", async () => {
    let jetzt = 1000;
    const { db, repo, stufen, sessions, dir } = await rig(() => jetzt);
    const record: SessionRecord = await sessions.create({ adapter: "dummy", project: dir });
    stufen.length = 0;
    for (let i = 1; i <= 300; i++) {
      jetzt += 1;
      repo.persistProgress({ ...record, lastSeq: record.lastSeq + i });
    }
    expect(stufen).toHaveLength(300);
    expect(stufen.filter((s) => s === FULL).length).toBeLessThanOrEqual(3);
    expect(stufen.filter((s) => s === FULL).length).toBeGreaterThan(0);
    expect(repo.get(record.id)?.lastSeq).toBe(record.lastSeq + 300);
    expect(stufe(db), "alle anderen Tabellen bleiben voll gesichert").toBe(FULL);
  });

  it("sichert Ereignisse im Takt, Kosten und Statuswechsel sofort", async () => {
    const { db, stufen, sessions, dir } = await rig(() => 0); // die Uhr steht: der Takt ist nie fällig
    const { id } = await sessions.create({ adapter: "dummy", project: dir });
    stufen.length = 0;
    await sessions.recordHubEvents(id, [{ type: "system", summary: "ohne Kosten", payload: { kind: "test" } }]);
    expect(stufen.at(-1)).not.toBe(FULL);
    await sessions.recordHubEvents(id, [{ type: "assistant", summary: "mit Kosten", payload: {}, costUsd: 0.5 }]);
    expect(stufen.at(-1)).toBe(FULL);
    stufen.length = 0;
    await sessions.stop(id); // der Statuswechsel voll, das Ereignis dazu im Takt
    expect(stufen).toContain(FULL);
    expect(sessions.get(id)?.status).toBe("stopped");
    expect(stufe(db)).toBe(FULL);
  });

  it("stellt die volle Sicherung auch nach einem Schreibfehler wieder her", () => {
    const db = new HubDatabase(":memory:");
    aufraeumen.push(() => db.close());
    const repo = new SqliteSessionRepository(db, () => 0);
    expect(() => repo.persistProgress({ metrics: {} } as unknown as SessionRecord)).toThrow();
    expect(stufe(db)).toBe(FULL);
  });
});
