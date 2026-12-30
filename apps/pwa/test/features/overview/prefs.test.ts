import { afterEach, describe, expect, it, vi } from "vitest";
import { createOverviewPrefs } from "../../../src/features/overview/infrastructure/prefs.ts";

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  } as Storage;
}

describe("Übersicht: Gerätezustand hinter dem Port (T112.121)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("liest Standardwerte und schreibt Ansicht sowie Ruhige-Wahl unter den bisherigen Schlüsseln", () => {
    const session = fakeStorage();
    const local = fakeStorage();
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("localStorage", local);
    const prefs = createOverviewPrefs();
    prefs.setSectionOpen("aktiv", false);
    expect(createOverviewPrefs().sectionOpen("aktiv")).toBe(false);
    expect(prefs.sectionOpen("pins")).toBe(true);
    expect(prefs.statusFilter()).toBe("all");
    expect(prefs.view()).toBeNull();
    expect(prefs.quietChoice()).toBeNull();
    prefs.setView("hosts");
    prefs.setQuietChoice(true);
    expect(session.getItem("ancientvoid.overviewView")).toBe("hosts");
    expect(local.getItem("ancientvoid.overview.quietOpen")).toBe("1");
    expect(prefs.sortierung?.()).toBeNull();
    prefs.setSortierung?.("stand");
    expect(createOverviewPrefs().sortierung?.()).toBe("stand");
    expect(prefs.view()).toBe("hosts");
    expect(prefs.quietChoice()).toBe(true);
    prefs.setQuietChoice(false);
    expect(local.getItem("ancientvoid.overview.quietOpen")).toBe("0");
    expect(prefs.headOpen()).toBe(false);
    prefs.setHeadOpen(true);
    expect(prefs.headOpen()).toBe(true);
    session.setItem("ancientvoid.overviewFilter", "recent");
    expect(prefs.statusFilter()).toBe("recent");
  });
});
