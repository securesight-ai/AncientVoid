import type { ListPage } from "../route.ts";
import { deskKey, deskNo } from "../desks/desks.ts";
import type { TabIconName } from "../TabIcon.tsx";

/** In der Vorgabereihenfolge (EPIC-P128 T128.2). Alles ab „swarms“ ist in der Leiste zunächst verborgen, siehe `DEFAULT_HIDDEN`. */
export const SIDEBAR_ENTRIES: readonly { id: string; label: string; icon: TabIconName; page?: ListPage }[] = [
  { id: "dashboard", label: "Start", icon: "uebersicht", page: "dashboard" },
  { id: "sessions", label: "Sessions", icon: "raster" },
  { id: "new", label: "Neue Session", icon: "neu", page: "new" },
  { id: "search", label: "Suchen", icon: "suche" },
  { id: "projects", label: "Projektansicht", icon: "baum" },
  { id: "terminal", label: "Terminal", icon: "terminal", page: "terminal" },
  { id: "vault", label: "Notizen", icon: "notizen", page: "vault" },
  { id: "mockups", label: "Entwürfe", icon: "entwuerfe", page: "mockups" },
  { id: "system", label: "System", icon: "system" },
  { id: "status", label: "Provider-Status", icon: "puls", page: "status" },
  { id: "automationen", label: "Automationen", icon: "automationen", page: "automationen" },
  { id: "settings", label: "Einstellungen", icon: "einstellungen", page: "settings" },
  { id: "swarms", label: "Swarms", icon: "swarms", page: "swarms" },
  { id: "fabric", label: "Fabric", icon: "fabric", page: "fabric" },
  { id: "media", label: "Medien", icon: "medien", page: "media" },
  { id: "analyse", label: "Analyse", icon: "graph", page: "analyse" },
  { id: "statistics", label: "Statistik", icon: "bericht", page: "statistics" },
  { id: "releasenotes", label: "Release-Notes", icon: "verlauf", page: "releasenotes" },
  { id: "pentest", label: "Pentest", icon: "scan", page: "pentest" },
  { id: "pc", label: "Am PC eintippen", icon: "browser", page: "pc" },
  { id: "netz", label: "Netz", icon: "netz", page: "netz" },
];

/**
 * Seiten unter dem Eintrag „System“: In der Leiste stehen sie nicht einzeln, sondern als Reiter oben auf der Seite.
 * Das Terminal bleibt ein eigener Eintrag. Schnellsuche und das Blatt „Mehr“ am Handy kennen sie weiter einzeln.
 */
export const SYSTEM_PAGES = ["status", "netz", "statistics", "pentest", "releasenotes", "pc"] as const satisfies readonly ListPage[];
export type SystemPage = (typeof SYSTEM_PAGES)[number];
export const isSystemPage = (page: string | null): page is SystemPage => SYSTEM_PAGES.some((p) => p === page);
/** Einträge, die in der Leiste nicht einzeln stehen. */
export const inSidebar = (id: string): boolean => !isSystemPage(id);

const LAST_SYSTEM_KEY = "ancientvoid.sidebar.lastSystem";
/** Der Eintrag „System“ öffnet die zuletzt besuchte System-Seite, sonst den Provider-Status. */
export function lastSystemPage(): SystemPage {
  try {
    const saved = localStorage.getItem(LAST_SYSTEM_KEY);
    return isSystemPage(saved) ? saved : "status";
  } catch {
    return "status";
  }
}
export function rememberSystemPage(page: string | null): void {
  if (!isSystemPage(page)) return;
  try { localStorage.setItem(LAST_SYSTEM_KEY, page); } catch { /* ohne Speicher gilt die Vorgabe */ }
}
const DEFAULT_ORDER = SIDEBAR_ENTRIES.map((e) => e.id);
/** Selten Gebrauchtes steht erst nach dem Einblenden in der Leiste; Schnellsuche und das Blatt „Mehr“ am Handy kennen es immer. */
const DEFAULT_HIDDEN = DEFAULT_ORDER.slice(DEFAULT_ORDER.indexOf("swarms"));
/** Katalogfolge bis Fassung 1: wer sie nie geändert hat, bekommt die neue Vorgabe. */
const V1_ORDER = ["dashboard", "search", "projects", "new", "swarms", "fabric", "media", "analyse", "vault", "automationen", "settings", "statistics", "terminal", "releasenotes", "pentest", "status", "pc", "mockups"];
/** Einträge, die je Ausbaustufe der Fassung 1 noch fehlten, älteste zuerst. */
const V1_MISSING = ["swarms fabric analyse pentest status pc mockups", "swarms fabric analyse status pc mockups", "fabric analyse status pc mockups", "analyse status pc mockups", "fabric analyse status pc", "analyse status pc", "status pc", ""];
/** Fassung 1 zeichnete in festen Bereichen; `order` galt nur innerhalb. In dieser Folge stand die Leiste tatsächlich da. */
const V1_AREAS = [["dashboard"], ["search", "projects", "new"], ["swarms", "fabric", "automationen"], ["vault", "media", "analyse", "mockups"], ["statistics", "terminal", "pentest", "releasenotes", "status", "pc"], ["settings"]];

export interface SidebarPreferences { order: string[]; hidden: string[]; minimized: boolean }
export const SIDEBAR_KEY = "ancientvoid.sidebar.v1";

const sidebarListeners = new Set<() => void>();

/** P101 T101.12: Modul-lokal statt window-CustomEvent. */
export function subscribeSidebar(fn: () => void): () => void {
  sidebarListeners.add(fn);
  return () => {
    sidebarListeners.delete(fn);
  };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

const v1Sidebar = (v1: readonly string[]) => V1_AREAS.flatMap((area, i) => [...(i === 1 ? ["sessions"] : []), ...v1.filter((id) => area.includes(id))]);

/**
 * BUG-0504: Fassung 1 speicherte schon beim Ein- und Ausklappen die ganze Folge mit, spätere Einträge hängte sie hinten an.
 * Alle Folgen, die so ohne eigenes Zutun entstanden sind; je Stufe wurde gespeichert oder auch nicht.
 */
function untouchedV1(): string[][] {
  let states: string[][] = [];
  for (const missing of V1_MISSING) {
    const catalog = V1_ORDER.filter((id) => !missing.split(" ").includes(id));
    const saved = states.map((order) => [...new Set([...order.filter((id) => catalog.includes(id)), ...catalog])]);
    states = [...new Map([...states, ...saved, catalog].map((order) => [order.join(), order])).values()];
  }
  return states.filter((order) => order.length === V1_ORDER.length);
}

/**
 * Gespeicherte Vorlieben: bekannte IDs zuerst, neue Einträge hinten. Fehlen Reihenfolge und Sichtbarkeit, gilt die Vorgabe.
 * Einen angepassten Stand der Fassung 1 übernimmt es so, wie die Leiste damals aussah (AC-P128-1).
 * `narrow`: am Handy speist die Auswahl das Blatt „Mehr“, dort ist ab Werk nichts verborgen.
 */
export function parseSidebar(raw: string | null, narrow = false): SidebarPreferences {
  let data: Partial<SidebarPreferences> & { v?: number; sessionsSeeded?: boolean } = {};
  try { data = JSON.parse(raw ?? "{}") ?? {}; } catch { /* Use the catalog defaults. */ }
  const ids = (value: unknown) => Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && DEFAULT_ORDER.includes(id)))] : null;
  const minimized = data.minimized === true;
  let hidden = ids(data.hidden);
  let order = ids(data.order);
  if (data.v !== 2) {
    const v1 = [...new Set([...(order ?? []), ...V1_ORDER])];
    if (!hidden?.length && untouchedV1().some((known) => same(known, v1))) order = hidden = null;
    else order = v1Sidebar(v1);
  } else if (order && !hidden?.length && untouchedV1().some((known) => same(v1Sidebar(known), order!))) {
    // Vor BUG-0504 als „angepasst“ übernommen und so in Fassung 2 gespeichert.
    order = hidden = null;
  }
  const prefs = order
    ? withSystem({ order: [...new Set([...order, ...DEFAULT_ORDER.filter((id) => id !== "system")])], hidden: hidden ?? [], minimized })
    : { order: [...DEFAULT_ORDER], hidden: hidden ?? (narrow ? [] : [...DEFAULT_HIDDEN]), minimized };
  return data.sessionsSeeded === true ? prefs : withSessions(prefs);
}

/** P0045: Stände ohne Merker holen „Sessions“ einmal unter „Start“ zurück; danach gilt wieder die eigene Wahl. */
function withSessions(prefs: SidebarPreferences): SidebarPreferences {
  const order = prefs.order.filter((id) => id !== "sessions");
  order.splice(order.indexOf("dashboard") + 1, 0, "sessions");
  return { ...prefs, order, hidden: prefs.hidden.filter((id) => id !== "sessions") };
}

/**
 * Eine eigene Anordnung ohne „System“ bekommt den Eintrag dort, wo ihre erste System-Seite stand. Waren alle
 * System-Seiten ausgeblendet, bleibt auch „System“ verborgen.
 */
function withSystem(prefs: SidebarPreferences): SidebarPreferences {
  if (prefs.order.includes("system")) return prefs;
  const at = prefs.order.findIndex((id) => isSystemPage(id));
  const order = [...prefs.order];
  order.splice(at < 0 ? order.length : at, 0, "system");
  const allHidden = SYSTEM_PAGES.every((page) => prefs.hidden.includes(page));
  return { ...prefs, order, hidden: allHidden ? [...prefs.hidden, "system"] : prefs.hidden };
}

const isNarrow = () => typeof matchMedia === "function" && matchMedia("(max-width: 699px)").matches;
/** EPIC-P128 T128.16: nur „eingeklappt“ gilt je Bildschirm; ein neuer übernimmt den Stand von Bildschirm 1. */
const MINIMIZED_KEY = "ancientvoid.sidebarMinimized";
export function loadSidebar(): SidebarPreferences {
  const prefs = parseSidebar(localStorage.getItem(SIDEBAR_KEY), isNarrow());
  const own = deskNo() > 1 ? localStorage.getItem(deskKey(MINIMIZED_KEY)) : null;
  return own === null ? prefs : { ...prefs, minimized: own === "1" };
}
/** Die Vorgabe dieses Geräts; `minimized` bleibt, wie es war. */
export const defaultSidebar = (minimized: boolean): SidebarPreferences => ({ ...parseSidebar(null, isNarrow()), minimized });

/** Wer bei der Vorgabe bleibt, speichert sie nicht mit: so erreichen ihn auch spätere Vorgaben. */
export function serializeSidebar({ order, hidden, minimized }: SidebarPreferences, narrow = false): string {
  const untouched = same(order, DEFAULT_ORDER) && sameSet(hidden, narrow ? [] : DEFAULT_HIDDEN);
  return JSON.stringify({ v: 2, sessionsSeeded: true, ...(untouched ? {} : { order, hidden }), minimized });
}
export function saveSidebar(value: SidebarPreferences): void {
  const shared = deskNo() > 1 ? { ...value, minimized: parseSidebar(localStorage.getItem(SIDEBAR_KEY)).minimized } : value;
  if (deskNo() > 1) localStorage.setItem(deskKey(MINIMIZED_KEY), value.minimized ? "1" : "0");
  localStorage.setItem(SIDEBAR_KEY, serializeSidebar(shared, isNarrow()));
  for (const fn of sidebarListeners) fn();
}
