import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useSwarms } = await import("../../../src/features/swarm/application/use-swarms.ts");
const { useNewSwarm } = await import("../../../src/features/swarm/application/use-new-swarm.ts");

const swarm = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: id, tasks: [], ...extra }) as never;

function setup(overrides: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>();
  const hub = {
    swarmsScope: "sc",
    swarmList: vi.fn(async () => [swarm("a"), swarm("b")]),
    swarmStart: vi.fn(async () => swarm("n")),
    swarmAnswer: vi.fn(async () => swarm("a", { title: "beantwortet" })),
    swarmCancel: vi.fn(async () => swarm("a", { title: "gestoppt" })),
    swarmArchive: vi.fn(async () => swarm("a", { archived: true })),
    swarmDelete: vi.fn(async () => undefined),
    adapters: vi.fn(async () => [{ id: "dummy" }]),
    projects: vi.fn(async () => ({ projects: [{ path: "/p", name: "p" }] })),
    ...overrides,
  };
  const frame = { cache: { key: async () => "k", read: (k: string) => (store.get(k) as never) ?? null, write: (k: string, v: unknown) => void store.set(k, v) } };
  return { hub, frame, store };
}

async function ready(s: ReturnType<typeof setup>) {
  const view = renderHook(() => useSwarms(s.hub as never), s.frame);
  await settle(); view.rerender(); await settle(); view.rerender();
  return view;
}

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useSwarms", () => {
  it("zeigt zuerst die Offlinekopie, lädt dann frisch und schreibt zurück", async () => {
    const s = setup();
    s.store.set("k", { at: "alt", list: [swarm("c")] });
    const view = renderHook(() => useSwarms(s.hub as never), s.frame);
    await settle(); view.rerender();
    expect(view.result.at).not.toBe("");
    await settle(); view.rerender();
    expect(view.result.swarms?.map((x) => x.id)).toEqual(["a", "b"]);
    expect(view.result.adapters).toEqual([{ id: "dummy" }]);
    expect(view.result.offline).toBe(false);
    expect((s.store.get("k") as { list: unknown[] }).list).toHaveLength(2);
    view.unmount();
  });

  it("gilt erst nach dem zweiten Fehlversuch als offline", async () => {
    const s = setup({ swarmList: vi.fn(async () => { throw new Error("tot"); }) });
    const view = await ready(s);
    expect(view.result.error).toBe("tot");
    expect(view.result.offline).toBe(false);
    vi.advanceTimersByTime(3000);
    await settle(); view.rerender();
    expect(view.result.offline).toBe(true);
    view.unmount();
  });

  it("pollt nach dem Unmount nicht weiter", async () => {
    const s = setup();
    const view = await ready(s);
    view.unmount();
    s.hub.swarmList.mockClear();
    vi.advanceTimersByTime(9000);
    expect(s.hub.swarmList).not.toHaveBeenCalled();
  });

  it("answer ersetzt die Zeile; Fehler landen in error", async () => {
    const s = setup();
    const view = await ready(s);
    await view.result.answer("a", "g", "ja");
    view.rerender();
    expect(view.result.swarms?.[0]?.title).toBe("beantwortet");
    expect(view.result.busy).toBe(false);
    s.hub.swarmAnswer.mockRejectedValueOnce(new Error("nein"));
    await view.result.answer("a", "g", "ja");
    view.rerender();
    expect(view.result.error).toBe("nein");
    view.unmount();
  });

  it("stop ersetzt die Zeile", async () => {
    const s = setup();
    const view = await ready(s);
    await view.result.stop("a");
    view.rerender();
    expect(s.hub.swarmCancel).toHaveBeenCalledWith("a", "Vom Nutzer gestoppt");
    expect(view.result.swarms?.[0]?.title).toBe("gestoppt");
    view.unmount();
  });

  it("archive meldet den neuen Zustand, remove entfernt die Zeile", async () => {
    const s = setup();
    const view = await ready(s);
    const archived = vi.fn();
    await view.result.archive("a", true, archived);
    expect(archived).toHaveBeenCalledWith(true);
    const removed = vi.fn();
    s.hub.swarmList.mockResolvedValue([swarm("b")]);
    await view.result.remove("a", removed);
    view.rerender();
    expect(removed).toHaveBeenCalled();
    expect(view.result.swarms?.map((x) => x.id)).toEqual(["b"]);
    view.unmount();
  });

  it("remove meldet Fehler und ruft onDone dann nicht", async () => {
    const s = setup({ swarmDelete: vi.fn(async () => { throw new Error("gesperrt"); }) });
    const view = await ready(s);
    const removed = vi.fn();
    await view.result.remove("a", removed);
    view.rerender();
    expect(removed).not.toHaveBeenCalled();
    expect(view.result.error).toBe("gesperrt");
    view.unmount();
  });
});

describe("useNewSwarm", () => {
  const draft = { title: " T ", goal: " G ", project: "/p", adapters: ["dummy"], coordinatorAdapter: " ", maxParallel: 2, modelsText: "a, ,b" };

  it("begrenzt den Rahmen auf die manuell besetzten Aufgaben", async () => {
    const s = setup();
    const view = renderHook(() => useNewSwarm(s.hub as never, vi.fn()));
    const plan = { tasks: [{ id: "T1", adapter: "pi", model: "local", title: "Plan", prompt: "Ziel", dependsOn: [] }] };
    await view.result.start({ ...draft, coordinatorAdapter: "codex", plan });
    expect(s.hub.swarmStart).toHaveBeenCalledWith(expect.objectContaining({
      plan, frame: expect.objectContaining({ coordinatorAdapter: null, adapters: ["pi"], models: ["local"] }),
    }));
  });

  it("verlangt Titel, Ziel und Adapter", async () => {
    const s = setup();
    const view = renderHook(() => useNewSwarm(s.hub as never, vi.fn()));
    await view.result.start({ ...draft, adapters: [] });
    view.rerender();
    expect(view.result.error).toContain("nötig");
    expect(s.hub.swarmStart).not.toHaveBeenCalled();
  });

  it("baut den Rahmen und meldet den Swarm", async () => {
    const s = setup();
    const onCreated = vi.fn();
    const view = renderHook(() => useNewSwarm(s.hub as never, onCreated));
    await view.result.start(draft);
    view.rerender();
    expect(s.hub.swarmStart).toHaveBeenCalledWith(expect.objectContaining({ title: "T", goal: "G", frame: expect.objectContaining({ coordinatorAdapter: null, models: ["a", "b"], maxParallel: 2 }) }));
    expect(onCreated).toHaveBeenCalled();
    expect(view.result.busy).toBe(false);
  });

  it("zeigt den Startfehler", async () => {
    const s = setup({ swarmStart: vi.fn(async () => { throw new Error("voll"); }) });
    const view = renderHook(() => useNewSwarm(s.hub as never, vi.fn()));
    await view.result.start(draft);
    view.rerender();
    expect(view.result.error).toBe("voll");
  });
});
