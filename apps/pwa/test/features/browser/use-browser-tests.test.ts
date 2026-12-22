import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useBrowserTests } = await import("../../../src/features/browser/application/use-browser-tests.ts");

function frame() {
  const api = {
    browserTests: vi.fn(async () => ({ runs: [] })),
    browserRunTest: vi.fn(async () => ({})),
    browserAbortTest: vi.fn(async () => ({ ok: true })),
    browserBlobUrl: vi.fn(async () => "blob:x"),
  };
  return { api, value: { api } };
}

describe("useBrowserTests", () => {
  it("ein ungültiger Testfall nennt den Fehler und ruft den Hub nicht", async () => {
    const f = frame();
    const view = renderHook(() => useBrowserTests("s1"), f.value);
    await settle();
    view.result.setText("{kein json");
    view.rerender();
    await view.result.start();
    view.rerender();
    expect(view.result.error).not.toBe("");
    expect(f.api.browserRunTest).not.toHaveBeenCalled();
    view.unmount();
  });

  it("Abbrechen ruft den Hub und lädt die Läufe neu", async () => {
    const f = frame();
    const view = renderHook(() => useBrowserTests("s1"), f.value);
    await settle();
    const loads = f.api.browserTests.mock.calls.length;
    await view.result.abort("run-7");
    expect(f.api.browserAbortTest).toHaveBeenCalledWith("s1", "run-7");
    expect(f.api.browserTests.mock.calls.length).toBe(loads + 1);
    view.unmount();
  });
});
