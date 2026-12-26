import { afterEach, describe, expect, it, vi } from "vitest";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { cleanup, fixture, resume } from "./interrupted-session.integration.support.ts";
import { providerErrorEvent } from "@ancientvoid/contracts";

afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

describe("ADR-0074 open work and automatic continuation", () => {

  it.each(["stop", "park"] as const)("a user %s during automatic startup kills the worker and a late start cannot resurrect it", async action => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const f = await fixture({ persistent: true, resume, auto: true, resumeGate: gate });
    await f.interrupt();
    await f.wait(async () => f.starts() === 2);
    const before = f.kills();
    await f.manager[action](f.record.id, "phone");
    expect(f.kills()).toBeGreaterThan(before);
    release();
    await f.manager.runHeartbeat();
    expect(f.manager.get(f.record.id)?.status).toBe(action === "stop" ? "stopped" : "parked");
    expect(f.starts()).toBe(2);
  });
  it("retries a technical network failure while preserving the native context", async () => {
    const f = await fixture({ persistent: true, resume, auto: true });
    f.context().emit({ type: "system", summary: "network failure", payload: { kind: "provider.error", category: "network" } });
    f.context().turn?.("idle");
    await f.wait(async () => f.starts() === 2);
    expect((await f.events()).some(e => e.payload.kind === "session.auto_resume_attempt")).toBe(true);
  });
  it("setzt nach einer mitten in der Antwort abgebrochenen Modellantwort von selbst fort (BUG-0477)", async () => {
    // Die Einordnung als `server` macht den Fall zu einer technischen Unterbrechung (ADR-0076):
    // Ist sie die einzige Pleite des Zuges, folgt die automatische Fortsetzung — begrenzt und im Journal gezählt.
    const f = await fixture({ persistent: true, resume, auto: true });
    f.context().emit(providerErrorEvent("pi", "Stream ended without finish_reason"));
    f.context().turn?.("idle");
    await f.wait(async () => f.starts() === 2);
    expect((await f.events()).some(e => e.payload.kind === "session.auto_resume_attempt")).toBe(true);
  });
  it("K7 restores registered external work without restarting its completed main turn", async () => {
    const f = await fixture({ persistent: true, resume, auto: true });
    await f.manager.activity(f.record.id, { id: "measurement", kind: "job", state: "running" });
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.main_turn_end"));
    await f.crash();
    const second = createSessionManager({ db: f.db, events: new EventStore(f.dir), adapters: f.registry, workers: f.runner });
    cleanup.push(() => second.shutdown({ keepWorkers: true }));
    await second.recoverAll();
    expect(second.get(f.record.id)?.status).toBe("working");
    expect(f.starts()).toBe(1);
    await second.activity(f.record.id, { id: "measurement", kind: "job", state: "completed" });
    expect(second.get(f.record.id)?.status).toBe("idle");
  });

  it("a failed automatic start blocks visibly instead of retrying indefinitely", async () => {
    const f = await fixture({ resume, auto: true, failResume: true });
    await f.interrupt();
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.recovery_blocked"));
    expect(f.manager.get(f.record.id)?.status).toBe("error");
    await f.manager.runHeartbeat();
    expect(f.starts()).toBe(2);
  });

  it("expired external work is a visible failure, never a successful completion", async () => {
    const f = await fixture({ persistent: true });
    await f.manager.activity(f.record.id, { id: "lost", kind: "job", state: "running" });
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.main_turn_end"));
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 100_000);
      await f.manager.runHeartbeat();
      expect(f.manager.get(f.record.id)?.status).toBe("error");
      expect((await f.events()).some(e => e.payload.kind === "session.recovery_blocked")).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it("keeps working after the main turn until its last background activity ends", async () => {
    const f = await fixture({ persistent: true });
    f.context().activity?.({ id: "child", kind: "agent", state: "running" });
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.main_turn_end") || f.manager.get(f.record.id)?.status === "idle");
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    expect((await f.events()).some(e => e.payload.kind === "session.turn_end")).toBe(false);
    f.context().activity?.({ id: "child", kind: "agent", state: "completed" });
    await f.wait(async () => f.manager.get(f.record.id)?.status === "idle" && (await f.events()).some(e => e.payload.kind === "session.turn_end"));
    expect((await f.events()).filter(e => e.payload.kind === "session.turn_end")).toHaveLength(1);
  });

  it("a provider failure followed by idle remains error, not a successful completion", async () => {
    const f = await fixture({ persistent: true, resume, auto: true });
    f.context().emit({ type: "system", summary: "limit", payload: { kind: "provider.error", category: "rate_limit" } });
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.turn_end"));
    expect(f.manager.get(f.record.id)?.status).toBe("error");
    expect((await f.events()).findLast(e => e.payload.kind === "session.turn_end")?.payload).toMatchObject({ reason: "error", code: null });
    await f.manager.runHeartbeat();
    expect(f.starts()).toBe(1);
  });

  it("automatically continues an unplanned loss through the input queue and journals the attempt", async () => {
    const f = await fixture({ resume, auto: true });
    await f.interrupt();
    await f.wait(async () => f.starts() === 2);
    expect((await f.events()).some(e => e.payload.kind === "session.auto_resume_attempt")).toBe(true);
    expect((await f.events()).some(e => e.payload.kind === "session.continued" && e.payload.actor === "auto-resume")).toBe(true);
    expect((await f.events()).filter(e => e.payload.kind === "session.prompt")).toHaveLength(1);
  });

  it("stops a crash loop after three attempts without a successful turn", async () => {
    const f = await fixture({ resume, auto: true });
    for (let i = 0; i < 3; i++) {
      await f.interrupt();
      await f.wait(async () => f.starts() === i + 2);
    }
    await f.interrupt();
    await f.wait(async () => (await f.events()).some(e => e.payload.kind === "session.recovery_blocked"));
    expect(f.starts()).toBe(4);
    expect(f.manager.get(f.record.id)?.status).toBe("interrupted");
    expect((await f.events()).filter(e => e.payload.kind === "session.auto_resume_attempt")).toHaveLength(3);
  });

  it("never resumes a user stop, even after heartbeat and late worker exit", async () => {
    const f = await fixture({ resume, auto: true });
    await f.manager.stop(f.record.id, "phone");
    f.exit(null);
    await f.manager.runHeartbeat();
    expect(f.starts()).toBe(1);
    expect(f.manager.get(f.record.id)?.status).toBe("stopped");
    expect((await f.events()).some(e => e.payload.kind === "session.auto_resume_attempt")).toBe(false);
  });

  it("ignores activity notifications from the old stopped generation", async () => {
    const f = await fixture({ persistent: true });
    const stale = f.context();
    await f.manager.stop(f.record.id, "phone");
    await f.manager.steer(f.record.id, { kind: "prompt", text: "new work" }, "phone");
    stale.activity?.({ id: "late", kind: "job", state: "running" });
    f.context().turn?.("idle");
    await f.wait(async () => f.manager.get(f.record.id)?.status === "idle");
    expect((await f.events()).some(e => e.payload.kind === "session.activity" && (e.payload.activity as { id?: string })?.id === "late")).toBe(false);
  });
});
