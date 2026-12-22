import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useCodeActions } = await import("../../../src/features/code/application/use-code-actions.ts");

/** EPIC-P119 T119.6 (AC-P119-3): ein laufender Befehl öffnet den Browser genau einmal, auch nach „Browser schließen“ und neuem Aufbau der Kachel. */
const run = { id: "r1", actionId: "dev", status: "running", output: "Local: http://localhost:5173/", outputTruncated: false, exitCode: null };

function frame() {
  const openBrowser = vi.fn();
  const sessionActions = vi.fn(async () => ({ actions: [], runs: [run] }));
  return {
    openBrowser,
    sessionActions,
    value: {
      api: { forHost: () => ({ sessionActions, runAction: vi.fn(), stopAction: vi.fn() }) },
      shell: { openBrowser, replyDraft: () => "" },
      openContent: () => false,
      autoOpenedRuns: new Set<string>(),
    },
  };
}

describe("useCodeActions", () => {
  it("öffnet die Loopback-Adresse eines laufenden Befehls einmal je App-Instanz", async () => {
    const f = frame();
    const first = renderHook(() => useCodeActions("s1", null, true), f.value);
    await settle();
    first.rerender();
    expect(first.result.runs).toHaveLength(1);
    expect(f.openBrowser).toHaveBeenCalledTimes(1);
    expect(f.openBrowser).toHaveBeenCalledWith("s1", "http://127.0.0.1:5173/");
    first.unmount();

    const second = renderHook(() => useCodeActions("s1", null, true), f.value);
    await settle();
    second.rerender();
    expect(f.openBrowser).toHaveBeenCalledTimes(1);
    second.unmount();
  });

  it("öffnet nichts, solange die Kachel nicht aktiv ist", async () => {
    const f = frame();
    const view = renderHook(() => useCodeActions("s1", null, false), f.value);
    await settle();
    view.rerender();
    expect(f.openBrowser).not.toHaveBeenCalled();
    view.unmount();
  });
});
