import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useQueueList, usePendingOwn } = await import("../../../src/features/session/application/use-queue.ts");

const item = (id: string, position: number, text = id) => ({ id, text, position, delivery: "queued", createdAt: `2026-01-0${position + 1}` });

/** Ohne lebende Leitung gilt der schnelle Takt. */
const offline = { key: "0", live: false };

function api(over: Record<string, unknown> = {}) {
  return fakeApi({
    sessionQueue: vi.fn(async () => [item("a", 0), item("b", 1)]),
    removeQueued: vi.fn(async () => ({})),
    sendQueuedNow: vi.fn(async () => ({})),
    editQueued: vi.fn(async () => ({})),
    ...over,
  });
}

describe("useQueueList", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("lädt sofort, holt alle 2,5 s nach und hört beim Unmount auf", async () => {
    const a = api();
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender().items.map((q) => q.id)).toEqual(["a", "b"]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
    view.unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
  });

  it("lässt die Liste bei einem Ladefehler stehen", async () => {
    const calls = [vi.fn(async () => [item("a", 0)]), vi.fn(async () => Promise.reject(new Error("net")))];
    const a = api({ sessionQueue: vi.fn(() => (calls.shift() ?? vi.fn(async () => []))()) });
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2500);
    expect(view.rerender().items.map((q) => q.id)).toEqual(["a"]);
    view.unmount();
  });

  it("streicht sofort und stellt bei einem Fehler zurück, mit Grund und Wiederholen", async () => {
    const a = api({ removeQueued: vi.fn(async () => Promise.reject(new Error("500"))) });
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    const first = view.rerender();
    first.remove(first.items[0]!);
    expect(view.rerender().items.map((q) => q.id)).toEqual(["b"]);
    await vi.advanceTimersByTimeAsync(0);
    const after = view.rerender();
    expect(after.items.map((q) => q.id).sort()).toEqual(["a", "b"]);
    expect(after.error).not.toBe("");
    expect(after.retry).toBeTypeOf("function");
    view.unmount();
  });

  it("lässt eine schon gestrichene Nachricht (404) weg", async () => {
    const a = api({ removeQueued: vi.fn(async () => Promise.reject({ status: 404 })) });
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    const first = view.rerender();
    first.remove(first.items[0]!);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender()).toMatchObject({ error: "", retry: null });
    expect(view.result.items.map((q) => q.id)).toEqual(["b"]);
    view.unmount();
  });

  it("„Jetzt senden“: Erfolg nimmt sie aus der Liste, ein Grund bleibt mit Wiederholen stehen", async () => {
    const send = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Adapter nimmt nichts an"));
    const a = api({ sendQueuedNow: send });
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    const first = view.rerender();
    first.sendNow(first.items[0]!);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender().items.map((q) => q.id)).toEqual(["b"]);
    view.result.sendNow(view.result.items[0]!);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender().error).toContain("Adapter nimmt nichts an");
    expect(view.result.items.map((q) => q.id)).toEqual(["b"]);
    view.unmount();
  });

  it("hängt optimistisch um und lädt bei einem Fehler neu", async () => {
    const a = api({ editQueued: vi.fn(async () => Promise.reject(new Error("x"))) });
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    const first = view.rerender();
    first.move(first.items[1]!, "front");
    expect(view.rerender().sorted.map((q) => q.id)).toEqual(["b", "a"]);
    expect(a.editQueued).toHaveBeenCalledWith("s1", "b", { move: "front" });
    await vi.advanceTimersByTimeAsync(0);
    const after = view.rerender();
    expect(after.error).not.toBe("");
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("ändert den Text getrimmt und ignoriert unveränderten oder leeren Text", async () => {
    const a = api();
    const view = renderHook(() => useQueueList(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    view.rerender().setEditing({ id: "a", text: "  neu  " });
    view.rerender().saveEdit();
    expect(a.editQueued).toHaveBeenCalledWith("s1", "a", { text: "neu" });
    expect(view.rerender().items[0]!.text).toBe("neu");
    expect(view.result.editing).toBeNull();
    view.result.setEditing({ id: "b", text: "  " });
    view.rerender().saveEdit();
    expect(a.editQueued).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe("Streifen und Chat fragen dieselbe Liste", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("teilen sich je Takt eine Anfrage", async () => {
    const a = api();
    const strip = renderHook(() => useQueueList(a, "s1", offline));
    const chat = renderHook(() => usePendingOwn(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.sessionQueue).toHaveBeenCalledTimes(1);
    expect([strip.rerender().items.length, chat.rerender().items.length]).toEqual([2, 2]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
    strip.unmount();
    chat.unmount();
  });

  it("BUG-0463: steht die Leitung, holt jede gemeldete Änderung sofort und einmal; sonst alle 10 s", async () => {
    const a = api();
    let refresh = { key: "0:0", live: true };
    const strip = renderHook(() => useQueueList(a, "s1", refresh));
    await vi.advanceTimersByTimeAsync(400);
    const chat = renderHook(() => usePendingOwn(a, "s1", refresh));
    await vi.advanceTimersByTimeAsync(9000);
    expect(a.sessionQueue).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1100);
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
    // Auch kurz nach einem Takt: der Stand von eben kennt die Änderung noch nicht.
    refresh = { key: "0:7", live: true };
    strip.rerender();
    chat.rerender();
    expect(a.sessionQueue).toHaveBeenCalledTimes(3);
    // Fällt die Leitung aus, gilt wieder der schnelle Takt.
    refresh = { key: "0:7", live: false };
    strip.rerender();
    chat.unmount();
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.sessionQueue).toHaveBeenCalledTimes(5);
    strip.unmount();
  });
});

describe("usePendingOwn", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("streicht und lädt bei einem Fehler neu, mit Grund", async () => {
    const a = api({ removeQueued: vi.fn(async () => Promise.reject(new Error("x"))) });
    const view = renderHook(() => usePendingOwn(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    view.rerender().remove("a");
    expect(view.rerender().items.map((q) => q.id)).toEqual(["b"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.rerender().error).not.toBe("");
    expect(a.sessionQueue).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("ändert den Text und bricht ohne Änderung ab", async () => {
    const a = api();
    const view = renderHook(() => usePendingOwn(a, "s1", offline));
    await vi.advanceTimersByTimeAsync(0);
    view.rerender().saveEdit("a", "a");
    expect(a.editQueued).not.toHaveBeenCalled();
    view.result.saveEdit("a", "neu");
    expect(a.editQueued).toHaveBeenCalledWith("s1", "a", { text: "neu" });
    view.unmount();
  });
});
