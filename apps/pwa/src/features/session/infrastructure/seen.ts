/**
 * T8.6: "new since your last visit" — a read cursor per device and
 * session (last event seq seen here). Per device on purpose: the phone
 * has not read what the PC showed.
 * T112.104: aus shared/seen.ts hierher; die Übersicht hat ihre eigene Kopie
 * (features/overview/infrastructure/seen.ts) mit demselben KEY.
 */
const KEY = "ancientvoid.seen";

type SeenMap = Record<string, number>;

function read(): SeenMap | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as SeenMap | null;
  } catch {
    return null;
  }
}

export const seenKey = (hostKey: string, sessionId: string) => `${hostKey}:${sessionId}`;

export function getSeen(key: string): number | null {
  const v = read()?.[key];
  return typeof v === "number" ? v : null;
}

export function markSeen(key: string, seq: number): void {
  const map = read() ?? {};
  if ((map[key] ?? -1) >= seq) return;
  map[key] = seq;
  const entries = Object.entries(map);
  // Keep it small: the 300 most recently written sessions.
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries.slice(-300))));
}
