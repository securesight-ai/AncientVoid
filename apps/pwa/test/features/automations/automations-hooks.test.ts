import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useAutomationsWorkspace } = await import("../../../src/features/automations/application/use-automations-workspace.ts");
const { useExternalJobs } = await import("../../../src/features/automations/application/use-external-jobs.ts");
const { useTempSession } = await import("../../../src/features/automations/application/use-temp-session.ts");
const { scheduleOf, useAutomationSave, useProjectActions, useSchedulePreview } = await import("../../../src/features/automations/application/use-automation-form.ts");
const { useAutomationDetail } = await import("../../../src/features/automations/application/use-automation-detail.ts");

/** Der Test-Kontext liefert für Frame und Client denselben Wert; er trägt deshalb beides. */
function setup(overrides: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>();
  const client = {
    automationsScope: "scope",
    automations: vi.fn(async () => [info("a1")]),
    automationActions: vi.fn(async () => ({ actions: [{ id: "x", label: "X" }] })),
    automationCreate: vi.fn(async () => ({})),
    automationUpdate: vi.fn(async () => ({})),
    automationHistory: vi.fn(async () => [{ claimKey: "c1" }]),
    automationResolve: vi.fn(async () => ({})),
    automationRunNow: vi.fn(async () => ({ state: "started" })),
    automationSetEnabled: vi.fn(async () => ({})),
    automationTemplate: vi.fn(async () => ({ project: "/p" })),
    externalJobs: vi.fn(async () => ({ atUtc: "2026-12-01T00:00:00Z", jobs: [] })),
    fleetHello: vi.fn(async () => ({ hostId: "h1" })),
    createSession: vi.fn(async () => ({ id: "s1" })),
    adapters: vi.fn(async () => [{ id: "dummy" }]),
    projects: vi.fn(async () => ({ projects: [{ path: "/p" }] })),
    swarmList: vi.fn(async () => []),
    ...overrides,
  };
  const frame = {
    ...client,
    cache: { key: async () => "k", read: (k: string) => (store.get(k) as never) ?? null, write: (k: string, v: unknown) => void store.set(k, v) },
    shell: { sessionHash: (id: string) => `#/s/${id}`, remoteHost: () => null },
  };
  return { client, frame, store };
}

function info(id: string) {
  return { definition: { id, enabled: false, generation: 1, target: { kind: "swarm", templateId: "t" } }, nextOccurrences: [] } as never;
}

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("location", { hash: "" });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useAutomationsWorkspace", () => {
  it("lädt Liste und Ziele und schreibt die Offlinekopie", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationsWorkspace(), s.frame);
    await settle(); view.rerender(); await settle(); view.rerender();
    expect(view.result.automations).toHaveLength(1);
    expect(view.result.adapters).toEqual([{ id: "dummy" }]);
    expect(view.result.offline).toBe(false);
    expect((s.store.get("k") as { list: unknown[] }).list).toHaveLength(1);
    view.unmount();
  });

  it("meldet Lesefehler und bleibt offline", async () => {
    const s = setup({ automations: vi.fn(async () => { throw new Error("tot"); }) });
    const view = renderHook(() => useAutomationsWorkspace(), s.frame);
    await settle(); view.rerender(); await settle(); view.rerender();
    expect(view.result.readError).toBe("tot");
    expect(view.result.offline).toBe(true);
    view.unmount();
  });

  it("pollt nach dem Unmount nicht weiter", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationsWorkspace(), s.frame);
    await settle();
    view.unmount();
    s.client.automations.mockClear();
    vi.advanceTimersByTime(10_000);
    expect(s.client.automations).not.toHaveBeenCalled();
  });

  it("perform wählt die gestartete Automation und setzt busy zurück", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationsWorkspace(), s.frame);
    await settle(); view.rerender(); await settle(); view.rerender();
    const onRan = vi.fn();
    await view.result.perform(info("a1"), "run", onRan);
    view.rerender();
    expect(onRan).toHaveBeenCalledWith("a1");
    expect(view.result.busy).toBe(false);
    expect(view.result.error).toBe("");
    view.unmount();
  });

  it("perform zeigt den Fehlertext", async () => {
    const s = setup({ automationRunNow: vi.fn(async () => { throw new Error("kaputt"); }) });
    const view = renderHook(() => useAutomationsWorkspace(), s.frame);
    await settle(); view.rerender(); await settle(); view.rerender();
    await view.result.perform(info("a1"), "run");
    view.rerender();
    expect(view.result.error).toBe("kaputt");
    view.unmount();
  });
});

describe("useExternalJobs", () => {
  it("lädt frisch und legt die Kopie ab", async () => {
    const s = setup();
    const view = renderHook(() => useExternalJobs(false, "k"), s.frame);
    await settle(); view.rerender();
    expect(view.result.data?.atUtc).toBe("2026-12-01T00:00:00Z");
    expect((s.store.get("k") as { external: unknown }).external).toBeTruthy();
    view.unmount();
  });

  it("zeigt offline den gespeicherten Stand ohne Abruf", async () => {
    const s = setup();
    s.store.set("k", { at: "x", list: [], histories: [], external: { atUtc: "alt", jobs: [] } });
    const view = renderHook(() => useExternalJobs(true, "k"), s.frame);
    await settle(); view.rerender();
    expect(view.result.data?.atUtc).toBe("alt");
    expect(s.client.externalJobs).not.toHaveBeenCalled();
    view.unmount();
  });

  it("meldet den Fehler", async () => {
    const s = setup({ externalJobs: vi.fn(async () => { throw new Error("nein"); }) });
    const view = renderHook(() => useExternalJobs(false, "k"), s.frame);
    await settle(); view.rerender();
    expect(view.result.readError).toBe("nein");
    view.unmount();
  });
});

describe("useTempSession", () => {
  it("prüft Pflichtfelder und startet dann", async () => {
    const s = setup();
    const view = renderHook(() => useTempSession(false), s.frame);
    await view.result.start({ harness: "", project: "", prompt: "" });
    view.rerender();
    expect(view.result.error).toContain("Pflicht");
    await view.result.start({ harness: "dummy", project: " /p ", prompt: "los" });
    view.rerender();
    expect(s.client.createSession).toHaveBeenCalledWith({ adapter: "dummy", project: "/p", prompt: "los" });
    expect(location.hash).toBe("#/s/s1");
    expect(view.result.busy).toBe(false);
  });

  it("sperrt offline", async () => {
    const s = setup();
    const view = renderHook(() => useTempSession(true), s.frame);
    await view.result.start({ harness: "dummy", project: "/p", prompt: "x" });
    view.rerender();
    expect(view.result.error).toContain("Offline");
    expect(s.client.createSession).not.toHaveBeenCalled();
  });
});

const draft = {
  label: "L", targetKind: "swarm" as const, templateId: "t", actionId: "", harness: "", model: "", project: "", workdir: "worktree" as const,
  scheduleKind: "preset" as const, preset: "daily" as const, localTime: "09:00", weekdays: [1], cron: "", timezone: "UTC",
  precheckActionId: "", maxParallel: 1, missedGraceMinutes: 5, promptText: "",
};

describe("useAutomationSave", () => {
  it("liest den Eigentümer-Host und legt an", async () => {
    const s = setup();
    const onSaved = vi.fn();
    const view = renderHook(() => useAutomationSave(null, false, onSaved), s.frame);
    await settle(); view.rerender();
    await view.result.save(draft);
    expect(s.client.automationCreate).toHaveBeenCalledTimes(1);
    expect((s.client.automationCreate.mock.calls[0] as unknown[])[0]).toMatchObject({ hostId: "h1", enabled: false, target: { kind: "swarm", templateId: "t" } });
    expect(onSaved).toHaveBeenCalled();
    view.unmount();
  });

  it("zeigt den Fehler des Hubs", async () => {
    const s = setup({ automationCreate: vi.fn(async () => { throw new Error("abgelehnt"); }) });
    const view = renderHook(() => useAutomationSave(null, false, vi.fn()), s.frame);
    await settle(); view.rerender();
    await view.result.save(draft);
    view.rerender();
    expect(view.result.error).toBe("abgelehnt");
    expect(view.result.busy).toBe(false);
    view.unmount();
  });

  it("verlangt ein Label", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationSave(null, false, vi.fn()), s.frame);
    await settle(); view.rerender();
    await view.result.save({ ...draft, label: " " });
    view.rerender();
    expect(view.result.error).toContain("Pflicht");
    expect(s.client.automationCreate).not.toHaveBeenCalled();
    view.unmount();
  });
});

describe("useProjectActions", () => {
  it("lädt die Aktionen erst mit Skript-Ziel und Projekt", async () => {
    const s = setup();
    const idle = renderHook(() => useProjectActions(false, "/p"), s.frame);
    await settle();
    expect(s.client.automationActions).not.toHaveBeenCalled();
    idle.unmount();
    const view = renderHook(() => useProjectActions(true, "/p"), s.frame);
    await settle(); view.rerender();
    expect(view.result.actions).toEqual([{ id: "x", label: "X" }]);
    expect(view.result.loading).toBe(false);
    view.unmount();
  });

  it("meldet den Fehler", async () => {
    const s = setup({ automationActions: vi.fn(async () => { throw new Error("weg"); }) });
    const view = renderHook(() => useProjectActions(true, "/p"), s.frame);
    await settle(); view.rerender();
    expect(view.result.error).toBe("weg");
    expect(view.result.actions).toBeNull();
    view.unmount();
  });
});

describe("useAutomationDetail", () => {
  it("lädt Verlauf und Vorlage, schreibt die Kopie", async () => {
    const s = setup();
    s.store.set("k", { at: "x", list: [], histories: [] });
    const view = renderHook(() => useAutomationDetail(info("a1"), false, "k"), s.frame);
    await settle(); view.rerender();
    expect(view.result.history).toHaveLength(1);
    expect(view.result.template).toBeTruthy();
    expect((s.store.get("k") as { histories: unknown[] }).histories).toHaveLength(1);
    view.unmount();
  });

  it("zeigt offline ohne Kopie den Hinweis und ruft nichts ab", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationDetail(info("a1"), true, "k"), s.frame);
    await settle(); view.rerender();
    expect(view.result.error).toContain("Offline");
    expect(s.client.automationHistory).not.toHaveBeenCalled();
    view.unmount();
  });

  it("resolve ruft onDone und lädt den Verlauf neu; Fehler landen in resolveError", async () => {
    const s = setup();
    const view = renderHook(() => useAutomationDetail(info("a1"), false, "k"), s.frame);
    await settle(); view.rerender();
    const done = vi.fn();
    await view.result.resolve("c1", " note ", done);
    expect(s.client.automationResolve).toHaveBeenCalledWith("a1", "c1", "note");
    expect(done).toHaveBeenCalled();
    s.client.automationResolve.mockRejectedValueOnce(new Error("nope"));
    await view.result.resolve("c1", "n", done);
    view.rerender();
    expect(view.result.resolveError).toBe("nope");
    view.unmount();
  });
});

describe("useSchedulePreview (AC-P128-6)", () => {
  const draft = { scheduleKind: "preset", preset: "daily", localTime: "08:00", weekdays: [1], cron: "", timezone: "Europe/Berlin" } as const;
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 330));

  it("fragt den Hub und verwirft die Antwort, sobald sich die Eingabe ändert", async () => {
    const automationPreview = vi.fn(async (schedule: { timezone: string }) => ({ occurrences: [{ utc: schedule.timezone, local: "" }] }));
    const s = setup({ automationPreview });
    let timezone: string = draft.timezone;
    const view = renderHook(() => useSchedulePreview(scheduleOf({ ...draft, weekdays: [1], timezone }), false), s.frame);
    await wait();
    expect(view.rerender().occurrences).toEqual([{ utc: "Europe/Berlin", local: "" }]);
    // Halb getippte Zone: Die alten Termine dürfen nicht mit ihr gezeichnet werden.
    timezone = "Europe/Lon";
    expect(view.rerender().occurrences).toBeNull();
    timezone = "Europe/London";
    view.rerender();
    await wait();
    expect(view.rerender().occurrences).toEqual([{ utc: "Europe/London", local: "" }]);
    expect(automationPreview).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("zeigt die Ablehnung des Hubs und fragt offline gar nicht", async () => {
    const automationPreview = vi.fn(async () => { throw new Error("IANA-Zeitzone erforderlich"); });
    const s = setup({ automationPreview });
    const view = renderHook(() => useSchedulePreview(scheduleOf({ ...draft, weekdays: [1] }), false), s.frame);
    await wait();
    expect(view.rerender()).toEqual({ occurrences: null, error: "IANA-Zeitzone erforderlich" });
    view.unmount();
    const offline = renderHook(() => useSchedulePreview(scheduleOf({ ...draft, weekdays: [1] }), true), s.frame);
    await wait();
    expect(automationPreview).toHaveBeenCalledTimes(1);
    offline.unmount();
  });
});
