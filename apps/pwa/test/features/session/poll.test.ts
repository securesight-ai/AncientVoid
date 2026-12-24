import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPoll } from "../../../src/features/session/application/poll.ts";

/** Ein Dokument, das nur Sichtbarkeit kennt. */
function stubDocument() {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as "visible" | "hidden",
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
  };
  vi.stubGlobal("document", doc);
  return { listeners, show: (state: "visible" | "hidden") => { doc.visibilityState = state; for (const fn of listeners) fn(); } };
}

describe("startPoll", () => {
  let doc: ReturnType<typeof stubDocument>;
  beforeEach(() => {
    vi.useFakeTimers();
    doc = stubDocument();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("überholt sich nicht: solange eine Anfrage läuft, fällt der Takt aus", async () => {
    const load = vi.fn(() => new Promise<number>((resolve) => setTimeout(() => resolve(1), 5000)));
    const stop = startPoll(load, () => undefined, 2000);
    await vi.advanceTimersByTimeAsync(4900);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1200);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  it("eine hängende Anfrage blockiert nicht für immer, und ihre späte Antwort gilt nicht mehr", async () => {
    let late = (_: string) => undefined as void;
    const load = vi.fn<() => Promise<string>>().mockImplementationOnce(() => new Promise((r) => (late = r))).mockResolvedValue("neu");
    const seen: string[] = [];
    const stop = startPoll(load, (v) => seen.push(v), 2000);
    await vi.advanceTimersByTimeAsync(10_000);
    late("alt");
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual(["neu"]);
    stop();
  });

  it("ruht bei verdecktem Dokument und lädt sofort, wenn es sichtbar wird", async () => {
    const load = vi.fn(async () => 1);
    const stop = startPoll(load, () => undefined, 2000);
    doc.show("hidden");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(load).toHaveBeenCalledTimes(1);
    doc.show("visible");
    expect(load).toHaveBeenCalledTimes(2);
    stop();
    expect(doc.listeners.size).toBe(0);
  });

  it("ein Fehlschlag lässt den Stand stehen, der nächste Takt holt nach; nach dem Ende gilt keine Antwort mehr", async () => {
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error("net")).mockResolvedValue(2);
    const seen: number[] = [];
    const stop = startPoll(load, (v) => seen.push(v), 2000);
    await vi.advanceTimersByTimeAsync(1900);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([2]);
    void vi.advanceTimersByTime(2000);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual([2]);
  });
});
