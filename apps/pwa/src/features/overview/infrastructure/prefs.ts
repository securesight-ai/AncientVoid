import type { OverviewPrefs } from "../application/ports.ts";

const FILTER_KEY = "ancientvoid.overviewFilter";
const VIEW_KEY = "ancientvoid.overviewView";
const QUIET_KEY = "ancientvoid.overview.quietOpen";
const HEAD_KEY = "ancientvoid.overview.headOpen";
const SORT_KEY = "ancientvoid.overview.sort";

/** Gerätezustand der Übersicht (Sitzungsfilter, Ansicht, „Ruhige" auf/zu, Reihenfolge) — Browser-Storage hinter dem Port. */
export function createOverviewPrefs(): OverviewPrefs {
  return {
    statusFilter: () => sessionStorage.getItem(FILTER_KEY) ?? "all",
    view: () => sessionStorage.getItem(VIEW_KEY),
    setView: (v) => sessionStorage.setItem(VIEW_KEY, v),
    sessionOrder: (section) => {
      try {
        const roh = localStorage.getItem("ancientvoid.overview.sessionOrder." + section);
        const liste = roh === null ? [] : (JSON.parse(roh) as unknown);
        return Array.isArray(liste) ? liste.filter((e): e is string => typeof e === "string") : [];
      } catch {
        return [];
      }
    },
    setSessionOrder: (section, keys) => localStorage.setItem("ancientvoid.overview.sessionOrder." + section, JSON.stringify(keys)),
    sectionOrder: () => {
      try {
        const roh = localStorage.getItem("ancientvoid.overview.sectionOrder");
        const liste = roh === null ? [] : (JSON.parse(roh) as unknown);
        return Array.isArray(liste) ? liste.filter((e): e is string => typeof e === "string") : [];
      } catch {
        return [];
      }
    },
    setSectionOrder: (order) => localStorage.setItem("ancientvoid.overview.sectionOrder", JSON.stringify(order)),
    sectionOpen: (key) => localStorage.getItem("ancientvoid.overview.open." + key) !== "0",
    setSectionOpen: (key, open) => localStorage.setItem("ancientvoid.overview.open." + key, open ? "1" : "0"),
    quietChoice: () => {
      const v = localStorage.getItem(QUIET_KEY);
      return v === null ? null : v === "1";
    },
    setQuietChoice: (open) => localStorage.setItem(QUIET_KEY, open ? "1" : "0"),
    headOpen: () => localStorage.getItem(HEAD_KEY) === "1",
    setHeadOpen: (open) => localStorage.setItem(HEAD_KEY, open ? "1" : "0"),
    sortierung: () => localStorage.getItem(SORT_KEY),
    setSortierung: (wahl) => localStorage.setItem(SORT_KEY, wahl),
  };
}
