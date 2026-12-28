// Tier A. EPIC-P110 T110.8: die Hooks des Netz-Cockpits — ein Bericht im Takt mit altem Stand und Fehler,
// der Host-Filter im Gerätespeicher, und die Seite, die nur liest, was der geöffnete Reiter braucht.
// Hook-Laufzeit ohne DOM wie in use-pentest.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useNetzBericht, useNetzFilter, useNetzSeite } = await import("../../../src/features/netz/application/use-netz.ts");

const speicher = new Map<string, string>();
/** Ein Frame mit gestelltem Client und Speicher im RAM. */
function frame(api: Record<string, unknown> = {}) {
  return {
    api: {
      zustand: vi.fn(async () => ({ hosts: [] })),
      dienste: vi.fn(async () => ({ hosts: [] })),
      datenorte: vi.fn(async () => ({ orte: [] })),
      ...api,
    },
    store: { read: (key: string) => speicher.get(key) ?? null, write: (key: string, value: string) => void speicher.set(key, value) },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  speicher.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useNetzBericht (EPIC-P110 T110.8)", () => {
  it("liest sofort und wiederholt im Takt; nach dem Unmount kommt nichts mehr", async () => {
    const laden = vi.fn(async () => ({ n: 1 }));
    const view = renderHook(() => useNetzBericht(laden, true, 15_000), {});
    expect(view.result.wert).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    view.rerender();
    expect(view.result).toEqual({ wert: { n: 1 }, fehler: "" });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(laden).toHaveBeenCalledTimes(2);
    view.unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(laden).toHaveBeenCalledTimes(2);
  });

  it("ein scheiterndes Lesen lässt den vorigen Stand stehen und nennt den Grund; ein gelungenes räumt ihn weg", async () => {
    let kaputt = false;
    const laden = vi.fn(async () => {
      if (kaputt) throw new Error("Hub weg");
      return "Stand";
    });
    const view = renderHook(() => useNetzBericht(laden, true, 1_000), {});
    await vi.advanceTimersByTimeAsync(0);
    view.rerender();
    kaputt = true;
    await vi.advanceTimersByTimeAsync(1_000);
    view.rerender();
    expect(view.result).toEqual({ wert: "Stand", fehler: "Hub weg" });
    kaputt = false;
    await vi.advanceTimersByTimeAsync(1_000);
    view.rerender();
    expect(view.result).toEqual({ wert: "Stand", fehler: "" });
    view.unmount();
  });

  it("ohne Aktivität liest der Hook nicht — der Reiter, der nicht gezeigt wird, fragt nichts", async () => {
    const laden = vi.fn(async () => 1);
    const view = renderHook(() => useNetzBericht(laden, false, 1_000), {});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(laden).not.toHaveBeenCalled();
    expect(view.result).toEqual({ wert: null, fehler: "" });
    view.unmount();
  });
});

describe("Filter und Seite des Netz-Cockpits", () => {
  it("der Host-Filter kommt aus dem Gerätespeicher und jede Wahl landet dort — ein kaputter Eintrag heißt „alle“", async () => {
    speicher.set("ancientvoid.netz.v1", "{kaputt");
    const f = frame();
    const view = renderHook(() => useNetzFilter(), f);
    expect(view.result[0]).toEqual({ host: null });
    view.result[1]({ host: "nas" });
    view.rerender();
    expect(view.result[0]).toEqual({ host: "nas" });
    expect(speicher.get("ancientvoid.netz.v1")).toBe('{"host":"nas"}');
    view.unmount();
    expect(renderHook(() => useNetzFilter(), f).result[0]).toEqual({ host: "nas" });
  });

  it("die Seite liest den Zustand immer, Dienste nur für Hardware und Dienste, Datenorte nur für ihren Reiter — mit der Klasse in der Abfrage", async () => {
    const f = frame();
    let tab: "hardware" | "dienste" | "backups" | "datenorte" | null = null;
    const view = renderHook(() => useNetzSeite(tab), f);
    await vi.advanceTimersByTimeAsync(0);
    expect([f.api.zustand.mock.calls.length, f.api.dienste.mock.calls.length, f.api.datenorte.mock.calls.length]).toEqual([1, 0, 0]);

    tab = "dienste";
    view.rerender();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.dienste).toHaveBeenCalledTimes(1);
    expect(f.api.datenorte).not.toHaveBeenCalled();

    tab = "backups";
    view.rerender();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.datenorte).not.toHaveBeenCalled();

    tab = "datenorte";
    view.rerender();
    await vi.advanceTimersByTimeAsync(0);
    view.rerender();
    expect(f.api.datenorte).toHaveBeenCalledTimes(1);
    expect(f.api.datenorte).toHaveBeenLastCalledWith(null);
    // Die Klasse ist Teil der Abfrage: Eine andere Klasse liest sofort neu, ohne auf den Takt zu warten.
    view.result.setKlasse("kalt");
    view.rerender();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.datenorte).toHaveBeenCalledTimes(2);
    expect(f.api.datenorte).toHaveBeenLastCalledWith("kalt");
    view.unmount();
  });
});
