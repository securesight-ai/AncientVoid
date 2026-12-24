import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveRefreshOf } from "../../../src/features/session/domain/live-refresh.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { fake, fakeApi } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { usePendingApprovals } = await import("../../../src/features/session/application/use-session-data.ts");

const event = (seq: number, type: string, kind?: string) => fake<NormalizedEvent>({ seq, type, payload: kind ? { kind } : {} });

describe("liveRefreshOf (BUG-0463)", () => {
  // Die Namen schreibt der Hub: approval-flow, tool-permissions, session-workplace, session-queue-flow, session-steer, session-halt.
  it.each([
    "session.steer_pending_approval",
    "session.budget_topup_pending_approval",
    "workspace.approval_required",
    "session.approval_decided",
    "session.agent_request",
  ])("%s ändert die Freigaben", (kind) => {
    expect(liveRefreshOf([event(1, "system", kind), event(2, "assistant")])).toEqual({ approvalsSeq: 1, queueSeq: 0 });
  });
  it("eine ausgelagerte Rückfrage zählt ohne `kind`", () => {
    expect(liveRefreshOf([event(4, "gate")]).approvalsSeq).toBe(4);
  });
  it.each(["session.queued", "session.unqueued", "session.dequeued", "session.queue_edited", "session.queue_moved", "session.queue_submitting", "session.queue_uncertain", "session.stopped"])("%s ändert die Vorgemerkten", (kind) => {
    expect(liveRefreshOf([event(1, "system", "session.queued"), event(3, "system", kind), event(5, "tool_use")]).queueSeq).toBe(3);
  });
  it("andere Ereignisse lösen nichts aus", () => {
    expect(liveRefreshOf([event(1, "user"), event(2, "system", "session.turn_end")])).toEqual({ approvalsSeq: 0, queueSeq: 0 });
  });
});

describe("usePendingApprovals (BUG-0463)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holt bei einem Ereignis sofort, sonst mit Leitung alle 10 s und ohne alle 2 s", async () => {
    const approvals = vi.fn(async () => [{ id: "r1", sessionId: "s1", status: "pending" }, { id: "r2", sessionId: "fremd", status: "pending" }]);
    const api = fakeApi({ approvals: approvals as never });
    let seq = 0;
    let live = true;
    const view = renderHook(() => usePendingApprovals(api, "s1", seq, live));
    await vi.advanceTimersByTimeAsync(9000);
    expect(approvals).toHaveBeenCalledTimes(1);
    expect(view.rerender().items.map((a) => a.id)).toEqual(["r1"]);
    seq = 12;
    view.rerender();
    expect(approvals).toHaveBeenCalledTimes(2);
    live = false;
    view.rerender();
    await vi.advanceTimersByTimeAsync(4000);
    expect(approvals).toHaveBeenCalledTimes(5);
    view.unmount();
  });

  it("eine abgelaufene Freigabe verschwindet zur Frist, ohne Ereignis im Strom", async () => {
    vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    const request = { id: "r1", sessionId: "s1", status: "pending", timeoutAt: new Date(Date.now() + 5000).toISOString() };
    // Beim zweiten Lesen hat der Hub den Ablauf gezogen.
    const approvals = vi.fn().mockResolvedValueOnce([request]).mockResolvedValue([{ ...request, status: "timed_out" }]);
    const api = fakeApi({ approvals: approvals as never });
    const view = renderHook(() => usePendingApprovals(api, "s1", 0, true));
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender().items.map((a) => a.id)).toEqual(["r1"]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(approvals).toHaveBeenCalledTimes(1);
    expect(view.rerender().items).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(approvals).toHaveBeenCalledTimes(2);
    expect(view.rerender().items).toEqual([]);
    view.unmount();
  });
});
