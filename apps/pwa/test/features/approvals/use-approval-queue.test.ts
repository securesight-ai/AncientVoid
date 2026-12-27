import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useApprovalQueue } = await import("../../../src/features/approvals/application/use-approval-queue.ts");

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { visibilityState: "visible" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  let changed = () => undefined as void;
  const approvals = vi.fn(async () => [{ id: "a1" }] as never[]);
  const frame = { api: { approvals }, onPendingChange: (fn: () => void) => ((changed = fn), () => undefined) };
  const view = renderHook(() => useApprovalQueue(), frame);
  return { view, approvals, change: () => changed() };
}

describe("Freigaben-Seite", () => {
  it("lädt beim Öffnen und bei jeder Änderung sofort, sonst nur alle 30 s", async () => {
    const s = setup();
    await tick(29_000);
    expect(s.approvals).toHaveBeenCalledTimes(1);
    s.change();
    expect(s.approvals).toHaveBeenCalledTimes(2);
    await tick(1500);
    expect(s.approvals).toHaveBeenCalledTimes(3);
    s.view.unmount();
  });

  it("ein Aussetzer leert die Liste nicht", async () => {
    const s = setup();
    await tick(1);
    s.approvals.mockRejectedValueOnce(new Error("offline"));
    s.change();
    await tick(1);
    s.view.rerender();
    expect(s.view.result.items).toHaveLength(1);
    s.view.unmount();
  });
});
