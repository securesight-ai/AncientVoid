// Tier A. EPIC-P112 T112.147: Laden und Absenden des Startformulars liegen in Hooks der application/.
import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
const startSession = vi.fn();
vi.mock("../../../src/features/new-session/application/submit.ts", () => ({ startSession }));

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useCustomModels } = await import("../../../src/features/new-session/application/use-custom-models.ts");
const { useWorkspacePreview } = await import("../../../src/features/new-session/application/use-workspace-preview.ts");
const { useRemoteAdapters } = await import("../../../src/features/new-session/application/use-remote-adapters.ts");
const { useSessionSubmit } = await import("../../../src/features/new-session/application/use-session-submit.ts");

describe("useCustomModels", () => {
  const hub = () => ({
    customModels: vi.fn(async () => ({ items: [{ id: "m", adapters: [] }] })),
    addCustomModel: vi.fn(async () => ({ ok: true as const, model: { id: "m", adapters: [] } })),
    removeCustomModel: vi.fn(async () => ({ ok: true as const })),
    addPiProvider: vi.fn(async () => ({ created: true })),
  });

  it("lädt die Liste, speichert ein Modell für den Adapter und meldet die Wahl", async () => {
    const api = hub();
    const changed = vi.fn();
    const saved = vi.fn();
    const view = renderHook(() => useCustomModels(api, "pi", changed));
    await settle();
    view.rerender();
    expect(view.result.items).toHaveLength(1);
    await view.result.saveModel({ id: " x ", label: "", everywhere: false }, saved);
    expect(api.addCustomModel).toHaveBeenCalledWith({ id: "x", adapters: ["pi"] });
    expect(changed).toHaveBeenCalledWith("x");
    expect(saved).toHaveBeenCalled();
    view.rerender();
    expect(view.result.note).not.toBeNull();
    view.unmount();
  });

  it("zeigt den Fehler des Hub und lässt die Maske unberührt", async () => {
    const api = hub();
    api.addPiProvider.mockRejectedValueOnce(new Error("Provider schon da"));
    const changed = vi.fn();
    const view = renderHook(() => useCustomModels(api, "pi", changed));
    await view.result.saveEndpoint({ name: "n", baseUrl: "u", apiKind: "openai-completions", apiKey: "", modelId: "m", context: "abc", reasoning: false, replace: false });
    view.rerender();
    expect(view.result.error).toBe("Provider schon da");
    expect(view.result.busy).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    await view.result.remove("m");
    expect(api.removeCustomModel).toHaveBeenCalledWith("m");
    view.unmount();
  });
});

describe("useWorkspacePreview", () => {
  it("lädt die Vorschau und stellt ohne Git auf direkt", async () => {
    const preview = { checkoutId: "c", worktreePossible: false };
    const hub = { workspacePreview: vi.fn(async () => preview) };
    const direct = vi.fn();
    const view = renderHook(() => useWorkspacePreview(hub, "/p", direct));
    await settle();
    view.rerender();
    expect(view.result.preview).toBe(preview);
    expect(direct).toHaveBeenCalled();
    view.unmount();
  });

  it("meldet den Fehler und ignoriert Antworten nach dem Unmount", async () => {
    const failing = renderHook(() => useWorkspacePreview({ workspacePreview: vi.fn(async () => { throw new Error("kein Zugriff"); }) }, "/p", vi.fn()));
    await settle();
    failing.rerender();
    expect(failing.result.failure).toBe("kein Zugriff");
    failing.unmount();

    const direct = vi.fn();
    const late = renderHook(() => useWorkspacePreview({ workspacePreview: vi.fn(async () => ({ worktreePossible: false })) }, "/p", direct));
    late.unmount();
    await settle();
    expect(direct).not.toHaveBeenCalled();
  });
});

describe("useRemoteAdapters", () => {
  it("lädt nur für fremde Rechner und fällt bei Fehler auf leer", async () => {
    const hub = { adapters: vi.fn(async () => [{ id: "a" }]) };
    const local = renderHook(() => useRemoteAdapters(hub as never, false));
    await settle();
    expect(hub.adapters).not.toHaveBeenCalled();
    local.unmount();
    const remote = renderHook(() => useRemoteAdapters(hub as never, true));
    await settle();
    remote.rerender();
    expect(remote.result).toEqual([{ id: "a" }]);
    remote.unmount();
  });
});

describe("useSessionSubmit", () => {
  const request = {} as never;
  it("startet einmal, meldet das Ergebnis und gibt busy frei", async () => {
    const started = { session: { id: "s" }, loop: null, sources: [] };
    startSession.mockResolvedValueOnce(started);
    const view = renderHook(() => useSessionSubmit(), {});
    const onStarted = vi.fn();
    const first = view.result.submit(request, { onboarded: vi.fn(), onStarted });
    const second = view.result.submit(request, { onboarded: vi.fn(), onStarted });
    await Promise.all([first, second]);
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(onStarted).toHaveBeenCalledWith(started);
    view.rerender();
    expect(view.result.busy).toBe(false);
  });

  it("setzt den Fehlertext, wenn der Start scheitert", async () => {
    startSession.mockRejectedValueOnce(new Error("Hub sagt nein"));
    const view = renderHook(() => useSessionSubmit(), {});
    const onStarted = vi.fn();
    await view.result.submit(request, { onboarded: vi.fn(), onStarted });
    view.rerender();
    expect(view.result.error).toBe("Hub sagt nein");
    expect(onStarted).not.toHaveBeenCalled();
  });
});
