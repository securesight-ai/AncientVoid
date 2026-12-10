import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BudgetGuard } from "../../../../../../apps/hub/src/features/sessions/domain/budget-guard.ts";
import type { Clock } from "../../../../../../apps/hub/src/features/sessions/domain/clock.ts";
import { SessionQueue, type SessionQueueStore, type QueuedPrompt } from "../../../../../../apps/hub/src/features/sessions/domain/session-queue.ts";
import { limitWindow } from "../../../../../../apps/hub/src/features/sessions/domain/session-state.ts";
import type { LiveSession } from "../../../../../../apps/hub/src/features/sessions/domain/session-state.ts";
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";

const domainDir = fileURLToPath(new URL("../../../../../../apps/hub/src/features/sessions/domain/", import.meta.url));

describe("T101.18 sessions domain purity", () => {
  it("domain/ enthält kein node:*-Import", async () => {
    const files = (await readdir(domainDir)).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const src = await readFile(join(domainDir, file), "utf8");
      expect(src, file).not.toMatch(/from\s+["']node:/);
      expect(src, file).not.toMatch(/require\(["']node:/);
    }
  });

  it("BudgetGuard.checkDailyCap nutzt injizierte Uhr, nicht Date.now", async () => {
    const parked: string[] = [];
    const live = {
      record: {
        id: "s1",
        status: "working",
        createdAt: "2026-12-03T10:00:00.000Z",
        costUsd: 2,
        parkReason: null,
      } as SessionRecord,
    } as LiveSession;
    const clock: Clock = {
      nowMs: () => Date.parse("2026-12-03T12:00:00.000Z"),
      nowIso: () => "2026-12-03T12:00:00.000Z",
    };
    const guard = new BudgetGuard(
      {
        session: () => live,
        sessions: () => [live],
        records: () => [live.record],
        emitSystem: async () => {},
        park: async (session, reason) => {
          parked.push(`${session.record.id}:${reason}`);
        },
        setStatus: async () => {},
        context: () => ({}) as never,
        persist: () => {},
      },
      1,
      clock,
    );
    await guard.checkDailyCap();
    expect(parked).toEqual(["s1:daily_cap"]);
  });

  it("SessionQueue speichert createdAt und id aus injizierten Quellen", () => {
    const rows: QueuedPrompt[] = [];
    const store: SessionQueueStore = {
      maxPosition: () => (rows.length ? Math.max(...rows.map((r) => r.position)) : -1),
      insert: (item) => {
        rows.push(item);
      },
      list: () => [...rows].sort((a, b) => a.position - b.position),
      updateText: () => false,
      writePositions: (_id, items) => {
        rows.splice(0, rows.length, ...items.map((q, i) => ({ ...q, position: i })));
      },
      count: () => rows.length,
      delete: (_sid, id) => {
        const i = rows.findIndex((r) => r.id === id);
        if (i < 0) return false;
        rows.splice(i, 1);
        return true;
      },
      deleteAll: () => {
        rows.length = 0;
      },
      sessionIds: () => [...new Set(rows.map((r) => r.sessionId))],
    };
    const queue = new SessionQueue(
      store,
      { nowMs: () => 0, nowIso: () => "2026-01-02T03:04:05.000Z" },
      { newId: () => "fixed-id" },
    );
    const item = queue.add("sess", "hallo", undefined, null);
    expect(item).toEqual({
      id: "fixed-id",
      sessionId: "sess",
      text: "hallo",
      actor: null,
      createdAt: "2026-01-02T03:04:05.000Z",
      position: 0,
    });
  });

  it("limitWindow verlangt now und wertet Fenster dagegen", () => {
    const events = [
      {
        usageQuota: {
          windows: [{ utilization: 1, resetsAt: "2026-12-03T18:00:00.000Z" }],
        },
      },
    ] as unknown as NormalizedEvent[];
    expect(limitWindow(events, Date.parse("2026-12-03T17:00:00.000Z")).blockedUntil).toBe("2026-12-03T18:00:00.000Z");
    expect(limitWindow(events, Date.parse("2026-12-03T19:00:00.000Z")).blockedUntil).toBeUndefined();
  });
});
