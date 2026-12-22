import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useInstallStatus } = await import("../../../src/features/settings/application/use-install-status.ts");
const { useVoiceSource } = await import("../../../src/features/settings/application/use-voice-source.ts");
const { useRestoreWindow } = await import("../../../src/features/settings/application/use-restore-window.ts");

function device(over: Record<string, unknown> = {}) {
  return {
    gatherDeviceStatus: vi.fn(async () => ({ s: 1 })),
    deviceStatusLines: vi.fn(() => ["a", "b"]),
    sendOrientationReport: vi.fn(async () => true),
    lockOrientation: vi.fn(async () => ({ ok: true, detail: "gelockt", how: "gelockt" })),
    ...over,
  };
}

describe("useInstallStatus", () => {
  it("lädt den Stand und meldet ihn an den Hub", async () => {
    const d = device();
    const view = renderHook(() => useInstallStatus(), { device: d });
    expect(view.result.lines).toBeNull();
    await settle();
    view.rerender();
    expect(view.result.lines).toEqual(["a", "b"]);
    expect(d.sendOrientationReport).toHaveBeenCalledWith("nicht-versucht", "Stand neu geprueft", { s: 1 });
    view.unmount();
  });

  it("zeigt bei Lesefehler einen Hinweis", async () => {
    const view = renderHook(() => useInstallStatus(), { device: device({ gatherDeviceStatus: vi.fn(async () => { throw new Error("x"); }) }) });
    await settle();
    view.rerender();
    expect(view.result.lines).toEqual(["Stand nicht lesbar"]);
    view.unmount();
  });

  it("übernimmt nach dem Aushängen kein Ergebnis mehr", async () => {
    const d = device();
    const view = renderHook(() => useInstallStatus(), { device: d });
    view.unmount();
    await settle();
    view.rerender();
    expect(view.result.lines).toBeNull();
    expect(d.sendOrientationReport).not.toHaveBeenCalled();
  });

  it("recheck liest neu", async () => {
    const d = device();
    const view = renderHook(() => useInstallStatus(), { device: d });
    await settle();
    view.result.recheck();
    view.rerender();
    await settle();
    expect(d.gatherDeviceStatus).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("orient sperrt, zeigt die Meldung und liest den Stand neu", async () => {
    const d = device();
    const view = renderHook(() => useInstallStatus(), { device: d });
    await settle();
    await view.result.orient("landscape");
    view.rerender();
    expect(d.lockOrientation).toHaveBeenCalledWith("landscape");
    expect(view.result.lockMsg).toBe("gelockt");
    expect(d.sendOrientationReport).toHaveBeenLastCalledWith("gelockt", "gelockt", { s: 1 });
    view.unmount();
  });
});

describe("useVoiceSource", () => {
  it("lädt den Status und hört auf Modus-Änderungen, bis ausgehängt", async () => {
    let listener: () => void = () => {};
    let modus = "auto";
    const off = vi.fn();
    const stt = {
      liesstModus: () => modus,
      sttStatus: vi.fn(async () => ({ available: true, engine: "w" })),
      subscribeSttModus: (fn: () => void) => ((listener = fn), off),
    };
    const view = renderHook(() => useVoiceSource(), { stt });
    await settle();
    view.rerender();
    expect(view.result.status).toEqual({ available: true, engine: "w" });
    modus = "lokal";
    listener();
    view.rerender();
    expect(view.result.modus).toBe("lokal");
    view.unmount();
    expect(off).toHaveBeenCalled();
  });
});

describe("useRestoreWindow", () => {
  it("meldet blockierte und wiederhergestellte Fenster", async () => {
    const openPopout = vi.fn().mockResolvedValueOnce("blocked").mockResolvedValueOnce("opened");
    const report = vi.fn();
    const view = renderHook(() => useRestoreWindow(report), { window: { openPopout } });
    view.result({ kind: "x" } as never);
    await settle();
    view.result({ kind: "x" } as never);
    await settle();
    expect(report.mock.calls.map((c) => c[0])).toEqual(["Fenster blockiert — bitte Pop-ups für diese Seite erlauben.", "Fenster wiederhergestellt."]);
    view.unmount();
  });
});
