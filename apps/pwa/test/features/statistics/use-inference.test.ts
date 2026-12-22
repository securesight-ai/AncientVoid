import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useInference } = await import("../../../src/features/statistics/application/use-inference.ts");

const status = { ok: true };
const list = { quellen: [{ id: "a", label: "A", status }, { id: "b", label: "B", status }] };

function frame(saved: Record<string, string> = {}) {
  const store = { read: (k: string) => saved[k] ?? null, write: vi.fn((k: string, v: string) => void (saved[k] = v)) };
  const api = { inferenceSources: vi.fn(async () => list), inferenceSnapshot: vi.fn(async () => ({ id: "snap" })) };
  return { store, api, value: { api, store } };
}

describe("useInference", () => {
  it("wählt ohne gespeicherte Auswahl die erste Quelle und merkt sie sich", async () => {
    const f = frame();
    const view = renderHook(() => useInference(), f.value);
    await settle();
    view.rerender();
    expect(view.result.auswahl).toBe("a");
    expect(f.store.write).toHaveBeenCalledWith("ancientvoid.inference.quelle", "a");
    view.unmount();
  });

  it("Quelle und Fenster wählen schreibt in den Speicher des Rahmens", async () => {
    const f = frame({ "ancientvoid.inference.quelle": "a" });
    const view = renderHook(() => useInference(), f.value);
    await settle();
    view.result.selectQuelle("b");
    view.result.selectFenster(6);
    view.rerender();
    expect(view.result.auswahl).toBe("b");
    expect(view.result.fensterH).toBe(6);
    expect(f.store.write).toHaveBeenCalledWith("ancientvoid.inference.quelle", "b");
    expect(f.store.write).toHaveBeenCalledWith("ancientvoid.inference.fenster", "6");
    view.unmount();
  });
});
