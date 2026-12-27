import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useCopyPath } = await import("../../../src/features/access/application/use-copy-path.ts");

describe("useCopyPath", () => {
  it("zeigt das Ergebnis des Kopierens und lässt sich zurücknehmen", async () => {
    const copyPath = vi.fn(async () => true);
    const view = renderHook(() => useCopyPath(), { copy: { copyPath } });
    expect(view.result.copied).toBe(false);
    view.result.copy("/x/.env");
    await settle();
    view.rerender();
    expect(copyPath).toHaveBeenCalledWith("/x/.env");
    expect(view.result.copied).toBe(true);
    view.result.reset();
    view.rerender();
    expect(view.result.copied).toBe(false);
    view.unmount();
  });

  it("bleibt aus, wenn das Kopieren abgelehnt wird", async () => {
    const view = renderHook(() => useCopyPath(), { copy: { copyPath: vi.fn(async () => false) } });
    view.result.copy("/x");
    await settle();
    view.rerender();
    expect(view.result.copied).toBe(false);
    expect(view.result.failed).toBe(true);
    view.unmount();
  });
});
