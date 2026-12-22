// Tier A. EPIC-P112 T112.147: Laden, Speichern und Ordnerwahl des Vault liegen in Hooks der application/.
import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useVaultNotes } = await import("../../../src/features/vault/application/use-vault-notes.ts");
const { useVaultPicker } = await import("../../../src/features/vault/application/use-vault-picker.ts");
const { useVaultEditor } = await import("../../../src/features/vault/application/use-vault-editor.ts");

const state = { configured: true, root: "/v" };
function frame(over: Record<string, unknown> = {}) {
  const api = {
    state: vi.fn(async () => state),
    files: vi.fn(async () => ({ files: [{ path: "a.md", editable: true }], truncated: false })),
    create: vi.fn(async (name: string) => ({ path: name })),
    browse: vi.fn(async () => ({ path: "", parent: null, roots: [], dirs: [] })),
    setRoot: vi.fn(async (root: string) => ({ configured: true, root })),
    read: vi.fn(async () => ({ text: "alt", revision: "r1", bytes: 3 })),
    save: vi.fn(async () => ({ revision: "r2" })),
    fileMeta: vi.fn(),
    ...over,
  };
  return { api, hashes: { vaultFile: (p: string) => `#/${p}`, pageVault: () => "#/v", vaultKnowledge: () => "" }, openContent: () => false, openPopout: vi.fn(), copyText: vi.fn(async () => true) };
}

describe("useVaultNotes", () => {
  it("lädt Status und Liste, legt Notizen an und meldet Fehler", async () => {
    const f = frame();
    const onError = vi.fn();
    const view = renderHook(() => useVaultNotes(onError), f);
    await settle();
    view.rerender();
    await settle();
    view.rerender();
    expect(view.result.state).toEqual(state);
    expect(view.result.files).toHaveLength(1);
    expect(view.result.picker).toBe(false);
    const created = vi.fn();
    await view.result.create("neu.md", created);
    expect(created).toHaveBeenCalledWith("neu.md");
    f.api.create.mockRejectedValueOnce(new Error("kaputt"));
    await view.result.create("x.md", created);
    expect(created).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("kaputt");
    view.unmount();
  });

  it("zeigt den Ladefehler, wenn der Status nicht kommt", async () => {
    const view = renderHook(() => useVaultNotes(vi.fn()), frame({ state: vi.fn(async () => { throw new Error("offline"); }) }));
    await settle();
    view.rerender();
    expect(view.result.loadError).toBe("offline");
    expect(view.result.state).toBeNull();
    view.unmount();
  });
});

describe("useVaultPicker", () => {
  it("wählt den Ordner und meldet den neuen Stand; Fehler landen in error", async () => {
    const f = frame();
    const done = vi.fn();
    const view = renderHook(() => useVaultPicker(done), f);
    await settle();
    view.rerender();
    expect(view.result.browse?.path).toBe("");
    await view.result.applyPath(" /neu ");
    expect(f.api.setRoot).toHaveBeenCalledWith("/neu");
    expect(done).toHaveBeenCalledWith({ configured: true, root: "/neu" });
    f.api.setRoot.mockRejectedValueOnce(new Error("nein"));
    await view.result.applyPath("/x");
    view.rerender();
    expect(view.result.error).toBe("nein");
    expect(view.result.applying).toBe(false);
    view.unmount();
  });
});

describe("useVaultEditor", () => {
  it("speichert nach der Verzögerung mit der letzten Revision und bricht beim Unmount ab", async () => {
    vi.useFakeTimers();
    const f = frame();
    const view = renderHook(() => useVaultEditor("a.md", true), f);
    view.rerender();
    const entered = view.result.enterEdit("a.md");
    await vi.advanceTimersByTimeAsync(0);
    await entered;
    view.rerender();
    expect(view.result.editMode).toBe(true);
    view.result.scheduleSave("neu");
    await vi.advanceTimersByTimeAsync(700);
    expect(f.api.save).toHaveBeenCalledWith("a.md", "neu", "r1");
    view.result.scheduleSave("noch neuer");
    view.unmount();
    await vi.advanceTimersByTimeAsync(700);
    expect(f.api.save).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("meldet Lesefehler im Editor", async () => {
    const f = frame({ read: vi.fn(async () => { throw new Error("weg"); }) });
    const view = renderHook(() => useVaultEditor("a.md", true), f);
    await view.result.enterEdit("a.md");
    view.rerender();
    expect(view.result.editorError).toBe("weg");
    view.unmount();
  });
});
