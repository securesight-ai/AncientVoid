// Tier A. EPIC-P112 T112.147: Laden, Speichern und Ordnerwahl des Vault liegen in Hooks der application/.
import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useVaultNotes } = await import("../../../src/features/vault/application/use-vault-notes.ts");
const { useVaultPicker } = await import("../../../src/features/vault/application/use-vault-picker.ts");
const { useVaultEditor } = await import("../../../src/features/vault/application/use-vault-editor.ts");

const ROOT = { current: "/v" };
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
  const drafts = new Map<string, { text: string; revision: string }>();
  const device = {
    drafts,
    readPrefs: () => ({ pins: {}, folders: [] }),
    writePrefs: vi.fn(),
    readDraft: (root: string, path: string) => drafts.get(`${root}:${path}`) ?? null,
    writeDraft: (root: string, path: string, draft: { text: string; revision: string } | null) => {
      if (draft) drafts.set(`${root}:${path}`, draft);
      else drafts.delete(`${root}:${path}`);
      return true;
    },
  };
  return { api, device, hashes: { vaultFile: (p: string) => `#/${p}`, pageVault: () => "#/v", vaultKnowledge: () => "" }, openContent: () => false, openPopout: vi.fn(), copyText: vi.fn(async () => true) };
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
    const view = renderHook(() => useVaultEditor("a.md", true, ROOT), f);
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
    const view = renderHook(() => useVaultEditor("a.md", true, ROOT), f);
    await view.result.enterEdit("a.md");
    view.rerender();
    expect(view.result.editorError).toBe("weg");
    view.unmount();
  });

  const conflict = () => Object.assign(new Error("Die Notiz hat sich geändert"), { status: 409 });
  /** Editor offen, anderswo geändert, eigener Text getippt: der Konflikt steht. */
  async function inConflict() {
    const f = frame();
    f.api.save.mockRejectedValueOnce(conflict());
    const view = renderHook(() => useVaultEditor("a.md", true, ROOT), f);
    await view.result.enterEdit("a.md");
    view.rerender();
    f.api.read.mockResolvedValue({ text: "fremd", revision: "r9", bytes: 5 });
    vi.useFakeTimers();
    view.result.scheduleSave("meins");
    await vi.advanceTimersByTimeAsync(700);
    vi.useRealTimers();
    view.rerender();
    return { f, view };
  }

  it("Konflikt: beide Fassungen bleiben, bis entschieden ist, geht nichts mehr hinaus (AC-P128-4)", async () => {
    const { f, view } = await inConflict();
    expect(view.result.conflict).toEqual({ text: "fremd", revision: "r9" });
    expect(view.result.text).toBe("meins");
    expect(f.device.drafts.get("/v:a.md")).toEqual({ text: "meins", revision: "r1" });
    vi.useFakeTimers();
    view.result.scheduleSave("meins 2");
    await vi.advanceTimersByTimeAsync(700);
    vi.useRealTimers();
    expect(f.api.save).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("„Meine speichern“ schreibt auf dem neuen Stand, „Andere übernehmen“ verwirft den Entwurf", async () => {
    const mine = await inConflict();
    mine.view.result.keepMine();
    await settle();
    expect(mine.f.api.save).toHaveBeenLastCalledWith("a.md", "meins", "r9");
    expect(mine.f.device.drafts.size).toBe(0);
    const theirs = await inConflict();
    theirs.view.result.takeTheirs();
    theirs.view.rerender();
    expect(theirs.view.result.text).toBe("fremd");
    expect(theirs.view.result.conflict).toBeNull();
    expect(theirs.f.device.drafts.size).toBe(0);
    expect(theirs.f.api.save).toHaveBeenCalledTimes(1);
  });

  it("„Beide behalten“ legt die eigene Fassung als Kopie ab; scheitert das, bleibt der Text", async () => {
    const { f, view } = await inConflict();
    f.api.create.mockRejectedValueOnce(new Error("voll"));
    await view.result.keepBoth(vi.fn());
    view.rerender();
    expect(view.result.text).toBe("meins");
    expect(view.result.conflict).not.toBeNull();
    const copied = vi.fn();
    f.api.create.mockRejectedValueOnce(conflict());
    await view.result.keepBoth(copied);
    view.rerender();
    const name = f.api.create.mock.calls.at(-1)![0];
    expect(name).toMatch(/^a (?:Kopie|Copy) \d{4}-\d\d-\d\d \d{4}-2$/);
    expect(f.api.save).toHaveBeenLastCalledWith(name, "meins", "r9");
    expect(view.result.text).toBe("fremd");
    expect(copied).toHaveBeenCalled();
  });

  it("nimmt einen Entwurf nach dem Neuladen wieder auf: gleicher Stand speichert, neuer Stand fragt", async () => {
    const same = frame();
    same.device.drafts.set("/v:a.md", { text: "entwurf", revision: "r1" });
    const first = renderHook(() => useVaultEditor("a.md", true, ROOT), same);
    expect(first.result.hasDraft).toBe(true);
    await first.result.enterEdit("a.md");
    await settle();
    expect(same.api.save).toHaveBeenCalledWith("a.md", "entwurf", "r1");
    expect(same.device.drafts.size).toBe(0);
    const newer = frame();
    newer.device.drafts.set("/v:a.md", { text: "entwurf", revision: "r0" });
    const second = renderHook(() => useVaultEditor("a.md", true, ROOT), newer);
    await second.result.enterEdit("a.md");
    second.rerender();
    expect(second.result.text).toBe("entwurf");
    expect(second.result.conflict).toEqual({ text: "alt", revision: "r1" });
    expect(newer.api.save).not.toHaveBeenCalled();
  });

  it("offline bleibt der Text als Entwurf und geht nach der Rückkehr hinaus", async () => {
    const f = frame();
    let online = false;
    const view = renderHook(() => useVaultEditor("a.md", online, ROOT), f);
    await view.result.enterEdit("a.md");
    view.rerender();
    view.result.scheduleSave("unterwegs");
    view.rerender();
    expect(f.device.drafts.get("/v:a.md")?.text).toBe("unterwegs");
    expect(f.api.save).not.toHaveBeenCalled();
    online = true;
    view.rerender();
    await settle();
    expect(f.api.save).toHaveBeenCalledWith("a.md", "unterwegs", "r1");
    view.unmount();
  });
});
