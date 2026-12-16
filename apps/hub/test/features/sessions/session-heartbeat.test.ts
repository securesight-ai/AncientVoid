import { describe, expect, it } from "vitest";
import type { SessionRecord } from "@ancientvoid/contracts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";
import { SessionHeartbeat, type SessionHeartbeatDeps } from "../../../src/features/sessions/application/session-heartbeat.ts";

function interrupted(archived: boolean): LiveSession {
  const record = { id: archived ? "archiviert" : "offen", status: "interrupted", archived, autoResumeOnLimit: false } as SessionRecord;
  return { record, adapter: {} as LiveSession["adapter"], handle: null, activities: new Map(), abort: new AbortController(), subscribers: new Set(), workdir: "/tmp", worktreeIsolated: false, budgetWarned: false };
}

/** BUG-0408: der Heartbeat plant die Wiederaufnahme archivierter Sessions nicht mehr ein. */
describe("SessionHeartbeat: Wiederaufnahme-Planung", () => {
  async function run(autoResumeInterrupted: boolean, ...sessions: LiveSession[]) {
    const live = new Map(sessions.map((session) => [session.record.id, session]));
    const scheduled: string[] = [];
    let running = false;
    const deps: SessionHeartbeatDeps = {
      live,
      activityTracker: { expire: async () => undefined } as unknown as SessionHeartbeatDeps["activityTracker"],
      autoResumeInterrupted,
      recovery: { schedule: (session: LiveSession) => scheduled.push(session.record.id) } as unknown as SessionHeartbeatDeps["recovery"],
      interruption: {} as SessionHeartbeatDeps["interruption"],
      logger: { info() {}, warn() {}, error() {}, debug() {} } as unknown as SessionHeartbeatDeps["logger"],
      isShuttingDown: () => false,
      isHeartbeatRunning: () => running,
      setHeartbeatRunning: (value) => { running = value; },
      setStatus: async () => undefined,
      emitSystem: async () => undefined,
    };
    await new SessionHeartbeat(deps).run();
    return scheduled;
  }

  it("plant eine unterbrochene Session ein, eine archivierte nicht", async () => {
    const open = interrupted(false);
    expect(await run(true, open)).toEqual([open.record.id]);
    expect(await run(false, open)).toEqual([]);
  });

  it("BUG-0408: eine archivierte, unterbrochene Session wird nicht eingeplant — auch mit autoResumeOnLimit", async () => {
    expect(await run(true, interrupted(true))).toEqual([]);
    const limit = interrupted(true);
    limit.record.autoResumeOnLimit = true;
    expect(await run(false, limit)).toEqual([]);
  });
});
