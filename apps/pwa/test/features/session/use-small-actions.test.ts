import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fake, fakeApi, frameWith } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useBusyAction } = await import("../../../src/features/session/application/use-busy-action.ts");
const { useShelfCopy } = await import("../../../src/features/session/application/use-shelf-copy.ts");
const { useBudgetTopUp } = await import("../../../src/features/session/application/use-budget-top-up.ts");
const { useApplyToProject } = await import("../../../src/features/session/application/use-apply-to-project.ts");
const { useHunkExpand } = await import("../../../src/features/session/application/use-hunk-expand.ts");
const { useLeadReclaim } = await import("../../../src/features/session/application/use-lead-check.ts");

describe("useBusyAction", () => {
  it("setzt busy während der Aktion und meldet den Erfolg", async () => {
    let finish!: () => void;
    const view = renderHook(() => useBusyAction());
    const done = view.result.run(() => new Promise<void>((resolve) => (finish = resolve)));
    expect(view.rerender().busy).toBe(true);
    finish();
    expect(await done).toBe(true);
    expect(view.rerender()).toMatchObject({ busy: false, error: null });
  });

  it("legt den Fehlertext ab, räumt busy und löscht ihn bei der nächsten Aktion", async () => {
    const view = renderHook(() => useBusyAction());
    expect(await view.result.run(() => Promise.reject(new Error("kaputt")))).toBe(false);
    expect(view.rerender()).toMatchObject({ busy: false, error: "kaputt" });
    await view.result.run(async () => undefined);
    expect(view.rerender().error).toBeNull();
  });

  it("nimmt auch einen Nicht-Error als Text", async () => {
    const view = renderHook(() => useBusyAction());
    await view.result.run(() => Promise.reject("roh"));
    expect(view.rerender().error).toBe("roh");
  });
});

describe("useShelfCopy", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("zeigt ok und danach wieder nichts; der Text geht mit der Herkunft in die Ablage", async () => {
    const copyIntoShelf = vi.fn(async () => true);
    const view = renderHook(() => useShelfCopy("befehl"), { shell: { copyIntoShelf } });
    await view.result.copy("ls");
    expect(copyIntoShelf).toHaveBeenCalledWith("ls", "befehl");
    expect(view.rerender().state).toBe("ok");
    await vi.advanceTimersByTimeAsync(1500);
    expect(view.rerender().state).toBe("");
  });

  it("zeigt fail, wenn die Ablage ablehnt", async () => {
    const view = renderHook(() => useShelfCopy("eintrag"), { shell: { copyIntoShelf: async () => false } });
    await view.result.copy("x");
    expect(view.rerender().state).toBe("fail");
  });
});

describe("useBudgetTopUp", () => {
  it("startet mit dem doppelten Budget und ignoriert ungültige Beträge", async () => {
    const requestBudgetTopUp = vi.fn(async () => ({}));
    const view = renderHook(() => useBudgetTopUp("s1", 2.5), frameWith(fakeApi({ requestBudgetTopUp })));
    expect(view.result.amount).toBe("5.00");
    view.result.setAmount("-1");
    await view.rerender().submit();
    expect(requestBudgetTopUp).not.toHaveBeenCalled();
  });

  it("meldet den Erfolg und danach busy=false", async () => {
    const requestBudgetTopUp = vi.fn(async () => ({}));
    const view = renderHook(() => useBudgetTopUp("s1", null), frameWith(fakeApi({ requestBudgetTopUp })));
    await view.result.submit();
    expect(requestBudgetTopUp).toHaveBeenCalledWith("s1", 2);
    expect(view.rerender()).toMatchObject({ busy: false });
    expect(view.result.message).not.toBe("");
  });

  it("zeigt den Grund der Freigabe-Antwort", async () => {
    const view = renderHook(() => useBudgetTopUp("s1", 1), frameWith(fakeApi({ requestBudgetTopUp: async () => Promise.reject(new Error("Freigabe offen")) })));
    await view.result.submit();
    expect(view.rerender()).toMatchObject({ busy: false, message: "Freigabe offen" });
  });
});

describe("useApplyToProject", () => {
  const frame = (applyToProject: ReturnType<typeof vi.fn>) => frameWith(fakeApi({ applyToProject }));

  it("fragt erst zurück, übernimmt dann und schließt die Rückfrage", async () => {
    const applyToProject = vi.fn(async () => ({ ok: true, files: 3, into: "main", commit: "abc" }));
    const view = renderHook(() => useApplyToProject("s1"), frame(applyToProject));
    view.result.ask();
    expect(view.rerender().confirming).toBe(true);
    await view.result.apply();
    const after = view.rerender();
    expect(applyToProject).toHaveBeenCalledWith("s1");
    expect(after).toMatchObject({ confirming: false, busy: false });
    expect(after.result?.ok).toBe(true);
  });

  it("zeigt den Grund einer Ablehnung und den Text eines Fehlers", async () => {
    const view = renderHook(() => useApplyToProject("s1"), frame(vi.fn(async () => ({ ok: false, detail: "Konflikt" }))));
    await view.result.apply();
    expect(view.rerender().result).toEqual({ ok: false, text: "Konflikt" });
    const broken = renderHook(() => useApplyToProject("s1"), frame(vi.fn(async () => Promise.reject(new Error("offline")))));
    await broken.result.apply();
    expect(broken.rerender().result).toEqual({ ok: false, text: "offline" });
  });
});

describe("useHunkExpand", () => {
  const hunk = { collapsed: false, body: "x" };
  const view = (sessionDiffHunk: ReturnType<typeof vi.fn>) =>
    renderHook(() => useHunkExpand("s1", "a.ts", "c1", 1), frameWith(fakeApi({ sessionDiffHunk })));

  it("lädt den Block mit dem Index und der Commit-Angabe", async () => {
    const call = vi.fn(async () => ({ path: "a.ts", hunks: [{ body: "0" }, hunk] }));
    const v = view(call);
    await v.result.expand();
    expect(call).toHaveBeenCalledWith("s1", "a.ts", "c1");
    expect(v.rerender()).toMatchObject({ expanded: hunk, loading: false });
  });

  it("bleibt zu, wenn der Block fehlt oder der Aufruf scheitert", async () => {
    const missing = view(vi.fn(async () => ({ path: "a.ts", hunks: [] })));
    await missing.result.expand();
    expect(missing.rerender()).toMatchObject({ expanded: null, loading: false });
    const failing = view(vi.fn(async () => Promise.reject(new Error("x"))));
    await failing.result.expand();
    expect(failing.rerender()).toMatchObject({ expanded: null, loading: false });
  });
});

describe("useLeadReclaim", () => {
  it("holt die Führung zurück und meldet einen Fehlschlag als Text", async () => {
    const ok = vi.fn(async () => ({ ok: true }));
    const view = renderHook(() => useLeadReclaim(fake({ handoverReclaim: ok }), "s1"));
    await view.result.reclaim();
    expect(ok).toHaveBeenCalledWith("s1");
    expect(view.rerender().error).toBeNull();
    const bad = renderHook(() => useLeadReclaim(fake({ handoverReclaim: async () => Promise.reject(new Error("Ziel weg")) }), "s1"));
    await bad.result.reclaim();
    await settle();
    expect(bad.rerender()).toMatchObject({ busy: false, error: "Ziel weg" });
  });
});
