import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useSttSource } = await import("../../../src/features/stt/application/use-stt-source.ts");

describe("useSttSource", () => {
  it("lädt den Hub-Status, folgt dem Modus und hört beim Aushängen auf", async () => {
    let listener: () => void = () => {};
    let modus = "auto";
    const off = vi.fn();
    const frame = {
      engine: { sttStatus: vi.fn(async () => ({ available: true, engine: "w" })) },
      mode: { liesstModus: () => modus, subscribeSttModus: (fn: () => void) => ((listener = fn), off) },
    };
    const view = renderHook(() => useSttSource(), frame);
    expect(view.result.status).toEqual({ available: false });
    await settle();
    view.rerender();
    expect(view.result.status).toEqual({ available: true, engine: "w" });
    modus = "browser";
    listener();
    view.rerender();
    expect(view.result.modus).toBe("browser");
    view.unmount();
    expect(off).toHaveBeenCalledTimes(1);
  });
});
