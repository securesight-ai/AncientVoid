import { KEY_ACTIONS, keyAction } from "./key-actions.ts";

/**
 * EPIC-P128 T128.11: was dieses Gerät an Kürzeln schon kann. Gespeichert werden je Aktion nur Zähler und der letzte
 * Tag, keine Texte; nichts davon geht an den Hub. Rechnen und Speichern sind getrennt, damit Tests die Uhr stellen.
 */
export type Stand = "neu" | "übt" | "sitzt";

export interface Learned {
  uses: number;
  /** Tage mit Nutzung und der letzte davon (JJJJ-MM-TT). */
  days: number;
  day: string;
  /** Klicks seit der letzten Nutzung per Taste oder Stimme. */
  clicks: number;
  total: number;
  /** Ein fälliger Hinweis, den Abstand oder Stundengrenze aufgehalten haben. */
  due: boolean;
}
export interface LearnedStore {
  actions: Record<string, Learned>;
  /** Zeitpunkte der Hinweise der letzten Stunde. */
  shown: number[];
}

const KEY = "ancientvoid.shortcutLearning.v1";
const HOUR_MS = 3_600_000;
const GAP_MS = 30_000;
const PER_HOUR = 6;
const CLICKS_TO_FORGET = 3;
const MAX = 9_999;
const NEW: Learned = { uses: 0, days: 0, day: "", clicks: 0, total: 0, due: false };
const EMPTY: LearnedStore = { actions: {}, shown: [] };

export const standOf = (e: Learned = NEW): Stand => (e.uses === 0 ? "neu" : e.uses >= 3 && e.days >= 2 ? "sitzt" : "übt");
const inc = (n: number) => Math.min(n + 1, MAX);
const dayOf = (now: Date) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const put = (store: LearnedStore, id: string, e: Learned): LearnedStore => ({ ...store, actions: { ...store.actions, [id]: e } });

/** Genutzt per Taste oder Stimme. */
export function withUse(store: LearnedStore, id: string, now: Date): LearnedStore {
  const e = store.actions[id] ?? NEW;
  const day = dayOf(now);
  return put(store, id, { ...e, uses: inc(e.uses), days: day === e.day ? e.days : inc(e.days), day, clicks: 0, due: false });
}

/** Geklickt. `hint` sagt, ob jetzt ein Hinweis kommt; `quiet` hält ihn auf (Tippen, Diktat), ohne ihn zu verlieren. */
export function withClick(store: LearnedStore, id: string, now: Date, quiet = false): { store: LearnedStore; hint: boolean } {
  const old = store.actions[id] ?? NEW;
  const e: Learned = { ...old, clicks: inc(old.clicks), total: inc(old.total) };
  const stand = standOf(e);
  const forgotten = stand === "sitzt" && e.clicks >= CLICKS_TO_FORGET;
  e.due = e.due || forgotten || (stand !== "sitzt" && ([1, 4, 10].includes(e.clicks) || (stand === "neu" && e.clicks % 25 === 0)));
  const shown = store.shown.filter((at) => at <= now.getTime() && now.getTime() - at < HOUR_MS);
  const free = shown.length < PER_HOUR && shown.every((at) => now.getTime() - at >= GAP_MS);
  if (!e.due || !free || quiet) return { store: put({ ...store, shown }, id, e), hint: false };
  // Vergessen: die Aktion übt wieder, und dieser Klick zählt als erster der neuen Staffel.
  const next: Learned = forgotten ? { ...e, uses: 1, days: 1, clicks: 1, due: false } : { ...e, due: false };
  return { store: put({ ...store, shown: [...shown, now.getTime()] }, id, next), hint: true };
}

/** Was als Nächstes lohnt: oft geklickt und noch nicht gelernt, sonst in Katalogfolge. */
export function suggestions(store: LearnedStore, count = 3): string[] {
  return KEY_ACTIONS.map((a) => ({ id: a.id, e: store.actions[a.id] ?? NEW }))
    .filter(({ e }) => standOf(e) !== "sitzt")
    .sort((a, b) => b.e.total - a.e.total)
    .slice(0, count)
    .map(({ id }) => id);
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), MAX) : 0);

/** Nur bekannte Aktionen und gültige Zahlen; damit ist die Größe durch den Katalog begrenzt. */
export function parseLearned(raw: string | null): LearnedStore {
  try {
    const data = JSON.parse(raw ?? "null") as { actions?: Record<string, Partial<Learned> | null>; shown?: unknown } | null;
    if (!data || typeof data !== "object") return EMPTY;
    const actions: Record<string, Learned> = {};
    for (const { id } of KEY_ACTIONS) {
      const e = data.actions?.[id];
      if (!e || typeof e !== "object") continue;
      actions[id] = {
        uses: count(e.uses), days: count(e.days), day: typeof e.day === "string" && /^\d{4}-\d\d-\d\d$/.test(e.day) ? e.day : "",
        clicks: count(e.clicks), total: count(e.total), due: e.due === true,
      };
    }
    return { actions, shown: Array.isArray(data.shown) ? data.shown.filter((n): n is number => typeof n === "number").slice(-PER_HOUR) : [] };
  } catch {
    return EMPTY;
  }
}

export const readLearned = (): LearnedStore => parseLearned(localStorage.getItem(KEY));

function write(store: LearnedStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Speicher voll oder gesperrt: dann lernt das Gerät gerade nichts dazu.
  }
}

export function noteUse(shortcutId: string): void {
  const action = keyAction(shortcutId);
  if (action) write(withUse(readLearned(), action.id, new Date()));
}

/** Zählt den Klick und sagt, ob ein Hinweis kommt. */
export function noteClick(shortcutId: string, quiet: boolean): boolean {
  const action = keyAction(shortcutId);
  if (!action) return false;
  const { store, hint } = withClick(readLearned(), action.id, new Date(), quiet);
  write(store);
  return hint;
}

export function resetLearned(): void {
  localStorage.removeItem(KEY);
}
