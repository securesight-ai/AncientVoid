import { useEffect, useState } from "preact/hooks";
import { close, closeAll, emptyWindows, focus, followHash, hashOf, neighbour, order, parseWindows, pin, type PhoneWindows } from "./phone-windows.ts";

/**
 * Fenster am Handy — Zustand, Speicher und Adresse (Modell: `phone-windows.ts`).
 * Ein Wechsel schreibt die Adresse per `location.replace`: der Router der App lädt die Ansicht,
 * die Browser-Historie wächst nicht mit jedem Wisch.
 */

const KEY = "ancientvoid.fenster";

/** Richtung des letzten Wechsels — die Bühne gleitet von dort herein. */
export type SwitchDir = "next" | "prev" | "none";

let state: PhoneWindows = load();
let dir: SwitchDir = "none";
let switcherOpen = false;
const subscribers = new Set<() => void>();

/**
 * Momentaufnahmen für die Karten im Wechsler — wie die Android-Übersicht. Kopiert wird der
 * gerenderte Baum (`cloneNode`, kein HTML-Neuparsen); IDs und Testkennungen fallen weg,
 * Medien und Rahmen werden zu leeren Flächen. Nur im Speicher, nie in `localStorage`.
 */
const snapshots = new Map<string, Element>();
const MAIN_KEY = "main";

function stripClone(root: Element): void {
  for (const el of [root, ...root.querySelectorAll("*")]) {
    el.removeAttribute("id");
    el.removeAttribute("data-testid");
    el.removeAttribute("autofocus");
  }
  for (const el of root.querySelectorAll("video, audio, iframe, canvas, object, embed")) el.replaceWith(document.createElement("div"));
}

/** Die sichtbare Ansicht des aktiven Fensters festhalten. */
function captureActive(): void {
  // Die Ansicht selbst — direkte Kinder von #app, ohne Überlagerungen (Wechsler, Blätter, Nyx).
  const views = document.querySelectorAll("#app > .app-page, #app > .session-live");
  if (views.length === 0) return;
  const shot = document.createElement("div");
  for (const view of views) shot.appendChild(view.cloneNode(true));
  stripClone(shot);
  snapshots.set(state.active ?? MAIN_KEY, shot);
}

export function snapshotOf(id: string | null): Element | undefined {
  return snapshots.get(id ?? MAIN_KEY);
}

function load(): PhoneWindows {
  try {
    return parseWindows(localStorage.getItem(KEY));
  } catch {
    return emptyWindows();
  }
}

function commit(next: PhoneWindows, nextDir: SwitchDir = dir): void {
  if (next === state && nextDir === dir) return;
  state = next;
  dir = nextDir;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Voller oder gesperrter Speicher: Fenster gelten bis zum Neuladen.
  }
  subscribers.forEach((fn) => fn());
}

function go(hash: string): void {
  if (location.hash !== hash) location.replace(hash);
}

function dirBetween(from: string | null, to: string | null): SwitchDir {
  const ids = order(state);
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  return b > a ? "next" : b < a ? "prev" : "none";
}

/** Folgt der Adresse (Links, Dock, Zurück); liefert die Abmeldung. */
export function followAddress(): () => void {
  const sync = () => {
    const next = followHash(state, location.hash || "#/");
    // Der Router rendert erst nach diesem Ereignis — der Baum zeigt noch die verlassene Ansicht.
    if (next.active !== state.active) captureActive();
    commit(next, "none");
  };
  sync();
  window.addEventListener("hashchange", sync);
  return () => window.removeEventListener("hashchange", sync);
}

/** Die aktuelle Ansicht als Fenster ablegen. */
export function pinCurrent(): void {
  const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  commit(pin(state, location.hash || "#/", id, Date.now()), "none");
  captureActive();
}

export function switchTo(id: string | null): void {
  captureActive();
  const nextDir = dirBetween(state.active, id);
  commit(focus(state, id), nextDir);
  go(hashOf(state, id));
}

/** Wisch nach links (+1) oder rechts (−1). false = kein Nachbar in dieser Richtung. */
export function cycle(step: 1 | -1): boolean {
  const target = neighbour(state, step);
  if (target === undefined) return false;
  switchTo(target);
  return true;
}

export function closeWindow(id: string): void {
  snapshots.delete(id);
  const wasActive = state.active === id;
  commit(close(state, id), "none");
  if (wasActive) go(hashOf(state, state.active));
}

export function closeAllWindows(): void {
  const wasInWindow = state.active !== null;
  for (const w of state.windows) snapshots.delete(w.id);
  commit(closeAll(state), "none");
  if (wasInWindow) go(state.mainHash);
}

export function setSwitcherOpen(open: boolean): void {
  if (switcherOpen === open) return;
  if (open) captureActive();
  switcherOpen = open;
  subscribers.forEach((fn) => fn());
}

export function useWindows(): { windows: PhoneWindows; dir: SwitchDir; switcherOpen: boolean } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    subscribers.add(fn);
    return () => {
      subscribers.delete(fn);
    };
  }, []);
  return { windows: state, dir, switcherOpen };
}
