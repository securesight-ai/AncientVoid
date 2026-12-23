import { parseAppHash } from "../route.ts";

/**
 * Fenster am Handy (Entwurf 2026-12-03_fenster, Variante A): die App selbst ist das Hauptfenster,
 * daneben liegen abgelegte Ansichten als Fenster. Pur und ohne DOM — Speicher, Adresse und Gesten
 * hängen in `phone-windows-store.ts`.
 *
 * Ein Fenster ist eine Ansicht mit eigener Adresse (Hash). Was „dieselbe Ansicht“ ist, entscheidet
 * `subjectOf`: der Reiterwechsel in einer Session oder ein Unterreiter einer Seite bleibt im Fenster,
 * eine andere Session, der Browser derselben Session oder eine andere Seite nicht.
 */

interface PhoneWindow {
  id: string;
  hash: string;
  openedAt: number;
}

export interface PhoneWindows {
  windows: PhoneWindow[];
  /** null = Hauptfenster (die normale Navigation). */
  active: string | null;
  /** Letzte Adresse des Hauptfensters — dorthin führt der Wechsel zurück. */
  mainHash: string;
}

/** Am Handy genügt eine Handvoll; das älteste ruhende Fenster weicht. */
export const MAX_WINDOWS = 6;

export function emptyWindows(): PhoneWindows {
  return { windows: [], active: null, mainHash: "#/" };
}

/** Wofür eine Adresse steht — Session, Swarm, Seite. Reiter und Fundstellen zählen nicht. */
export function subjectOf(hash: string): string {
  const swarm = /^#\/swarms\?(?:.*&)?swarm=([^&]+)/.exec(hash);
  if (swarm?.[1]) return `swarm:${swarm[1]}`;
  const route = parseAppHash(hash || "#/");
  if (route.view === "tail" && route.browser) return `browser:${route.hostId ?? ""}:${route.sessionId}`;
  if (route.view === "tail") return `session:${route.hostId ?? ""}:${route.sessionId}`;
  if (route.view === "list") return `page:${route.page}`;
  // EPIC-P115: jede App-Seite ist ihr eigenes Fenster.
  if (route.view === "app") return `app:${route.appId}`;
  if (route.view === "projectfile") return `file:${route.hostId ?? ""}:${route.projectPath}:${route.file}`;
  return `view:${route.view}`;
}

const activeWindow = (s: PhoneWindows): PhoneWindow | undefined => s.windows.find((w) => w.id === s.active);

/** Die aktuelle Ansicht als Fenster ablegen. Liegt sie schon, wird nur dorthin gewechselt.
 * Das Hauptfenster kehrt danach zur Übersicht zurück: die Ansicht lebt jetzt im Fenster. */
export function pin(s: PhoneWindows, hash: string, id: string, now: number): PhoneWindows {
  const subject = subjectOf(hash);
  const existing = s.windows.find((w) => subjectOf(w.hash) === subject);
  if (existing) return { ...s, active: existing.id, windows: s.windows.map((w) => (w.id === existing.id ? { ...w, hash } : w)) };
  let windows = [...s.windows, { id, hash, openedAt: now }];
  while (windows.length > MAX_WINDOWS) {
    const oldest = windows.filter((w) => w.id !== id).sort((a, b) => a.openedAt - b.openedAt)[0]!;
    windows = windows.filter((w) => w.id !== oldest.id);
  }
  const mainHash = s.active === null && subjectOf(s.mainHash) === subject ? "#/" : s.mainHash;
  return { windows, active: id, mainHash };
}

export function close(s: PhoneWindows, id: string): PhoneWindows {
  const idx = s.windows.findIndex((w) => w.id === id);
  if (idx === -1) return s;
  const windows = s.windows.filter((w) => w.id !== id);
  if (s.active !== id) return { ...s, windows };
  // Das aktive Fenster geht zu: Nachbar links, sonst das Hauptfenster.
  return { ...s, windows, active: idx > 0 ? windows[idx - 1]!.id : null };
}

export function closeAll(s: PhoneWindows): PhoneWindows {
  return { ...s, windows: [], active: null };
}

/** Reihenfolge beim Wischen: Hauptfenster, dann die Fenster in Ablage-Reihenfolge. */
export function order(s: PhoneWindows): (string | null)[] {
  return [null, ...s.windows.map((w) => w.id)];
}

export function hashOf(s: PhoneWindows, id: string | null): string {
  if (id === null) return s.mainHash;
  return s.windows.find((w) => w.id === id)?.hash ?? s.mainHash;
}

/** Nächstes (+1) oder voriges (−1) Fenster; ohne Fenster bleibt alles, wie es ist. Kein Umlauf. */
export function neighbour(s: PhoneWindows, dir: 1 | -1): string | null | undefined {
  const ids = order(s);
  if (ids.length < 2) return undefined;
  const idx = Math.max(0, ids.indexOf(s.active));
  const next = idx + dir;
  if (next < 0 || next >= ids.length) return undefined;
  return ids[next];
}

export function focus(s: PhoneWindows, id: string | null): PhoneWindows {
  if (id !== null && !s.windows.some((w) => w.id === id)) return s;
  return { ...s, active: id };
}

/**
 * Die Adresse hat sich geändert (Link, Dock, Zurück). Bleibt sie beim Thema des aktiven Fensters,
 * wandert das Fenster mit (Reiterwechsel). Gehört sie einem anderen Fenster, wird es aktiv.
 * Sonst ist es Navigation — die gehört dem Hauptfenster.
 */
export function followHash(s: PhoneWindows, hash: string): PhoneWindows {
  const subject = subjectOf(hash);
  const current = activeWindow(s);
  if (current && subjectOf(current.hash) === subject) {
    return current.hash === hash ? s : { ...s, windows: s.windows.map((w) => (w.id === current.id ? { ...w, hash } : w)) };
  }
  const owner = s.windows.find((w) => subjectOf(w.hash) === subject);
  if (owner) return { ...s, active: owner.id, windows: s.windows.map((w) => (w.id === owner.id ? { ...w, hash } : w)) };
  if (s.active === null && s.mainHash === hash) return s;
  return { ...s, active: null, mainHash: hash };
}

/** Gespeicherter Stand ist unvertrauenswürdig: kaputte Einträge fallen weg, nie ein leeres Fenster. */
export function parseWindows(raw: string | null): PhoneWindows {
  if (!raw) return emptyWindows();
  try {
    const data = JSON.parse(raw) as Partial<PhoneWindows>;
    const windows = (Array.isArray(data.windows) ? data.windows : [])
      .filter((w): w is PhoneWindow => !!w && typeof w.id === "string" && typeof w.hash === "string" && w.hash.startsWith("#/") && typeof w.openedAt === "number")
      .slice(-MAX_WINDOWS);
    const active = typeof data.active === "string" && windows.some((w) => w.id === data.active) ? data.active : null;
    const mainHash = typeof data.mainHash === "string" && data.mainHash.startsWith("#/") ? data.mainHash : "#/";
    return { windows, active, mainHash };
  } catch {
    return emptyWindows();
  }
}
