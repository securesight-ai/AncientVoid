import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
const loadCheckpoint = vi.fn();
vi.mock("../../../src/features/git-graph/application/entire.ts", () => ({ loadCheckpoint }));

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useCheckpoint } = await import("../../../src/features/git-graph/application/use-checkpoint.ts");

describe("useCheckpoint", () => {
  it("zeigt loading, dann den geladenen Stand; bei anderer Id wieder loading", async () => {
    loadCheckpoint.mockResolvedValue({ status: "ready" });
    const api = {} as never;
    let id = "c1";
    const view = renderHook(() => useCheckpoint(api, "/p", null, id));
    expect(view.result).toEqual({ status: "loading" });
    await settle();
    view.rerender();
    expect(view.result).toEqual({ status: "ready" });
    id = "c2";
    view.rerender();
    expect(view.result).toEqual({ status: "loading" });
    view.unmount();
  });

  it("verwirft ein Ergebnis nach dem Aushängen", async () => {
    let resolve!: (v: unknown) => void;
    loadCheckpoint.mockReturnValue(new Promise((r) => (resolve = r)));
    const view = renderHook(() => useCheckpoint({} as never, "/p", null, "c1"));
    view.unmount();
    resolve({ status: "ready" });
    await settle();
    view.rerender();
    expect(view.result).toEqual({ status: "loading" });
  });
});
