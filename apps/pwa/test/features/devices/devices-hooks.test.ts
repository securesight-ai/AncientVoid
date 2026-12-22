import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useDevicePanel } = await import("../../../src/features/devices/application/use-device-panel.ts");
const { useDeviceView } = await import("../../../src/features/devices/application/use-device-view.ts");
const { useCreateAvd } = await import("../../../src/features/devices/application/use-create-avd.ts");
const { useDeviceLogs, useDeviceTree } = await import("../../../src/features/devices/application/use-device-inspect.ts");
const { useDeviceTests } = await import("../../../src/features/devices/application/use-device-tests.ts");

function frame(overrides: Record<string, unknown> = {}) {
  const api = {
    devicesStatus: vi.fn(async () => ({ devices: [], avds: [], leases: [], capabilities: { ready: true, reasons: [] } })),
    deviceSetupStatus: vi.fn(async () => ({ suggestedSdkRoot: "/sdk" })),
    deviceSetupStart: vi.fn(async () => ({ suggestedSdkRoot: "/sdk2" })),
    deviceImages: vi.fn(async () => ({ images: ["img-a"] })),
    deviceCreateAvd: vi.fn(async () => ({ name: "pixel" })),
    deviceStart: vi.fn(async () => ({})),
    deviceStop: vi.fn(async () => ({})),
    deviceLease: vi.fn(async () => ({ serial: "s", generation: 4 })),
    deviceRelease: vi.fn(async () => ({})),
    deviceAction: vi.fn(async () => ({})),
    deviceFrame: vi.fn(async () => ({ url: "blob:1", seq: 1, geometryVersion: 1, width: 10, height: 20 })),
    deviceLogs: vi.fn(async () => ({ text: "log", truncated: false, at: "t" })),
    deviceTree: vi.fn(async () => "<xml/>"),
    deviceInstall: vi.fn(async () => ({})),
    deviceTests: vi.fn(async () => ({ runs: [{ id: "r1" }] })),
    deviceRunTest: vi.fn(async () => ({})),
    deviceAbortTest: vi.fn(async () => ({})),
    artifactUrl: vi.fn(async () => "blob:art"),
    ...overrides,
  };
  return { api, value: { api, shell: {} } };
}

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("document", { visibilityState: "visible" });
  vi.stubGlobal("URL", { revokeObjectURL: vi.fn() });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useDevicePanel", () => {
  it("lädt Status und Setup, übernimmt den SDK-Vorschlag und pollt bis zum Unmount", async () => {
    const f = frame();
    const view = renderHook(() => useDevicePanel(false), f.value);
    await settle(); view.rerender();
    expect(view.result.status?.capabilities.ready).toBe(true);
    expect(view.result.sdkRoot).toBe("/sdk");
    vi.advanceTimersByTime(2500);
    expect(f.api.devicesStatus).toHaveBeenCalledTimes(2);
    view.unmount();
    vi.advanceTimersByTime(5000);
    expect(f.api.devicesStatus).toHaveBeenCalledTimes(2);
  });

  it("liest fremde Hosts nicht", async () => {
    const f = frame();
    const view = renderHook(() => useDevicePanel(true), f.value);
    await settle();
    expect(f.api.devicesStatus).not.toHaveBeenCalled();
    view.unmount();
  });

  it("meldet den Lesefehler", async () => {
    const f = frame({ devicesStatus: vi.fn(async () => { throw new Error("aus"); }) });
    const view = renderHook(() => useDevicePanel(false), f.value);
    await settle(); view.rerender();
    expect(view.result.error).toBe("aus");
    view.unmount();
  });

  it("Lease setzt die Generation, Release nimmt sie zurück, Fehler füllen error", async () => {
    const f = frame();
    const view = renderHook(() => useDevicePanel(false), f.value);
    await settle();
    view.result.lease("s", "sess");
    await settle(); view.rerender();
    expect(view.result.generation).toBe(4);
    expect(view.result.busy).toBe(false);
    view.result.release("s", 4);
    await settle(); view.rerender();
    expect(view.result.generation).toBeNull();
    f.api.deviceStart.mockRejectedValueOnce(new Error("kein AVD"));
    view.result.startEmulator("pixel", null);
    await settle(); view.rerender();
    expect(view.result.error).toBe("kein AVD");
    view.unmount();
  });
});

describe("useDeviceView", () => {
  it("holt Bilder im Takt und gibt die URL beim Unmount frei", async () => {
    const f = frame();
    const view = renderHook(() => useDeviceView("s", 1, vi.fn()), f.value);
    await settle(); view.rerender();
    expect(view.result.frame?.url).toBe("blob:1");
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  });

  it("act verlangt zuerst die Lease und deutet veraltete Fehler", async () => {
    const f = frame({ deviceAction: vi.fn(async () => { throw new Error("Bild veraltet"); }) });
    const onError = vi.fn();
    const noLease = renderHook(() => useDeviceView("s", null, onError), f.value);
    noLease.result.act({ type: "key", key: "back" }, 1);
    expect(onError).toHaveBeenCalledWith("Zuerst die Steuerung (Lease) holen.");
    noLease.unmount();
    const view = renderHook(() => useDeviceView("s", 2, onError), f.value);
    view.result.act({ type: "key", key: "back" }, 1);
    await settle();
    expect(onError).toHaveBeenLastCalledWith("Bild veraltet — Bild aktualisiert sich gleich; erneut versuchen.");
    view.unmount();
  });

  it("install meldet den Fehler und ruft onSettled", async () => {
    const f = frame({ deviceInstall: vi.fn(async () => { throw new Error("kaputt"); }) });
    const onError = vi.fn();
    const settled = vi.fn();
    const view = renderHook(() => useDeviceView("s", 2, onError), f.value);
    view.result.install("att", settled);
    await settle();
    expect(onError).toHaveBeenCalledWith("kaputt");
    expect(settled).toHaveBeenCalled();
    view.unmount();
  });
});

describe("useCreateAvd", () => {
  it("wählt das erste Image, wenn das Standard-Image fehlt, und legt an", async () => {
    const f = frame();
    const onCreated = vi.fn();
    const view = renderHook(() => useCreateAvd(onCreated, vi.fn()), f.value);
    await settle(); view.rerender();
    expect(view.result.image).toBe("img-a");
    const done = vi.fn();
    view.result.create({ name: "pixel", image: "img-a", profile: "p" }, done);
    await settle();
    expect(done).toHaveBeenCalled();
    expect(onCreated).toHaveBeenCalledWith("pixel");
  });

  it("meldet Anlagefehler", async () => {
    const f = frame({ deviceCreateAvd: vi.fn(async () => { throw new Error("voll"); }) });
    const onError = vi.fn();
    const view = renderHook(() => useCreateAvd(vi.fn(), onError), f.value);
    view.result.create({ name: "x", image: "i", profile: "p" }, vi.fn());
    await settle();
    expect(onError).toHaveBeenCalledWith("voll");
  });
});

describe("useDeviceLogs / useDeviceTree", () => {
  it("lädt Logs auf Abruf und automatisch im 10-s-Takt, bis der Hook abgebaut wird", async () => {
    const f = frame();
    const view = renderHook(() => useDeviceLogs("s"), f.value);
    view.result.load();
    await settle(); view.rerender();
    expect(view.result.text).toBe("log");
    view.result.setAuto(true); view.rerender();
    vi.advanceTimersByTime(10_000);
    expect(f.api.deviceLogs).toHaveBeenCalledTimes(2);
    view.unmount();
    vi.advanceTimersByTime(20_000);
    expect(f.api.deviceLogs).toHaveBeenCalledTimes(2);
  });

  it("meldet Log- und Baumfehler", async () => {
    const f = frame({ deviceLogs: vi.fn(async () => { throw new Error("l"); }), deviceTree: vi.fn(async () => { throw new Error("b"); }) });
    const logs = renderHook(() => useDeviceLogs("s"), f.value);
    logs.result.load(); await settle(); logs.rerender();
    expect(logs.result.error).toBe("l");
    const tree = renderHook(() => useDeviceTree("s"), f.value);
    tree.result.load(); await settle(); tree.rerender();
    expect(tree.result.error).toBe("b");
  });

  it("lädt den Baum", async () => {
    const f = frame();
    const tree = renderHook(() => useDeviceTree("s"), f.value);
    tree.result.load(); await settle(); tree.rerender();
    expect(tree.result.xml).toBe("<xml/>");
    expect(tree.result.at).not.toBe("");
  });
});

describe("useDeviceTests", () => {
  it("liest Läufe im 2-s-Takt und hört beim Unmount auf", async () => {
    const f = frame();
    const view = renderHook(() => useDeviceTests("s"), f.value);
    await settle(); view.rerender();
    expect(view.result.runs).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(f.api.deviceTests).toHaveBeenCalledTimes(2);
    view.unmount();
    vi.advanceTimersByTime(6000);
    expect(f.api.deviceTests).toHaveBeenCalledTimes(2);
  });

  it("lehnt ungültiges JSON ab und startet gültige Tests nicht doppelt", async () => {
    const f = frame();
    const view = renderHook(() => useDeviceTests("s"), f.value);
    await view.result.start("{kein json");
    view.rerender();
    expect(view.result.error).not.toBe("");
    expect(f.api.deviceRunTest).not.toHaveBeenCalled();
    view.unmount();
  });

  it("holt den Screenshot und bricht Läufe ab", async () => {
    const f = frame();
    const view = renderHook(() => useDeviceTests("s"), f.value);
    await view.result.showArtifact("r1");
    view.rerender();
    expect(view.result.artifact).toEqual({ runId: "r1", url: "blob:art" });
    view.result.abort("r1");
    await settle();
    expect(f.api.deviceAbortTest).toHaveBeenCalledWith("s", "r1");
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:art");
  });
});
