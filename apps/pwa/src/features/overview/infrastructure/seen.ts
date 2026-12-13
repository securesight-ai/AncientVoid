/** Kopie aus shared/seen.ts (EPIC-P112 T112.66) — gleicher KEY, Gerätezustand. */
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

export function initSeen(sessions: { key: string; lastSeq: number }[]): void {
  if (read() !== null) return;
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(sessions.map((s) => [s.key, s.lastSeq]))));
}

function getSeen(key: string): number | null {
  const v = read()?.[key];
  return typeof v === "number" ? v : null;
}

export function isUnseen(key: string, lastSeq: number): boolean {
  const seen = getSeen(key);
  return lastSeq > (seen ?? 0);
}
