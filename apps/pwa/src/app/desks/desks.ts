import { closeTile, emptyWorkspace, isLayoutFixed, parseWorkspace, serializeWorkspace, visibleTiles, type TileRef, type Workspace } from "../workspace/tiles.ts";

/**
 * EPIC-P128 T128.16: mehrere Bildschirme. Jeder ist die volle App unter `/?desk=<n>` mit eigenem Speicherplatz;
 * Bildschirm 1 ist die App ohne Zusatz und behält den bisherigen Schlüssel. Hier stehen nur Regeln und Ablage,
 * der Kanal liegt in `windows/`, die Verdrahtung in `use-desks.ts`.
 */
const WORKSPACE_KEY = "ancientvoid.workspace";
const MAX_DESK = 99;
/** So lange bleibt eine vergebene Nummer belegt, bis ihr Fenster sich meldet. */
const RESERVED_MS = 30_000;

export function deskFromSearch(search: string): number {
  const raw = new URLSearchParams(search).get("desk") ?? "";
  const n = /^[1-9]\d?$/.test(raw) ? Number(raw) : 1;
  return n;
}
export const deskNo = (): number => (typeof location === "undefined" ? 1 : deskFromSearch(location.search));

/** Schlüssel, die je Bildschirm gelten. Alles andere teilen sich die Bildschirme eines Geräts. */
export const deskKey = (base: string, n: number = deskNo()): string => (n === 1 ? base : `${base}.${n}`);
export const workspaceKey = (n?: number): string => deskKey(WORKSPACE_KEY, n);

export const sessionKey = (ref: { sessionId: string; hostId?: string | null | undefined }): string => `${ref.hostId ?? ""}:${ref.sessionId}`;
export const isSessionTile = (ref: TileRef | null): ref is TileRef => ref !== null && ref.sessionId !== "" && (!ref.content || ref.content.kind === "session");

export function readDesk(storage: Pick<Storage, "getItem">, n: number): Workspace {
  return parseWorkspace(storage.getItem(workspaceKey(n)));
}

/** Gespeicherte weitere Bildschirme, auch geschlossene. Bildschirm 1 gibt es immer und steht nicht darin. */
function storedDesks(storage: Storage): number[] {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? "")
    .map((key) => (key.startsWith(`${WORKSPACE_KEY}.`) ? Number(key.slice(WORKSPACE_KEY.length + 1)) : NaN))
    .filter((n) => Number.isInteger(n) && n >= 2 && n <= MAX_DESK)
    .sort((a, b) => a - b);
}

const hasContent = (ws: Workspace) => ws.slots.some(Boolean) || (ws.detached ?? []).length > 0;

/** Geschlossene Bildschirme, die noch etwas zeigen würden. Ein leerer ist kein Verlust und wird nicht angeboten. */
export function closedDesks(storage: Storage, live: readonly number[]): number[] {
  return storedDesks(storage).filter((n) => !live.includes(n) && hasContent(readDesk(storage, n)));
}

/**
 * Nummer für ein neues Fenster: die kleinste freie. Der Eintrag entsteht vor dem Öffnen, damit zwei Fenster nie
 * dieselbe Nummer tragen. Er übernimmt das Layout und beginnt mit freien Kacheln. null = keine Nummer frei.
 */
export function reserveDesk(storage: Storage, from: Workspace, live: readonly number[], now: number): number | null {
  const stored = storedDesks(storage);
  const taken = (n: number) => {
    if (live.includes(n)) return true;
    if (!stored.includes(n)) return false;
    if (hasContent(readDesk(storage, n))) return true;
    const at = (JSON.parse(storage.getItem(workspaceKey(n)) ?? "{}") as { reservedAt?: unknown } | null)?.reservedAt;
    return typeof at === "number" && now - at < RESERVED_MS;
  };
  for (let n = 2; n <= MAX_DESK; n++) {
    if (taken(n)) continue;
    const fresh: Workspace = { ...emptyWorkspace(), layout: from.layout, ...(from.sizes ? { sizes: from.sizes } : {}), layoutFixed: isLayoutFixed(from) };
    storage.setItem(workspaceKey(n), JSON.stringify({ ...JSON.parse(serializeWorkspace(fresh)), reservedAt: now }));
    return n;
  }
  return null;
}

/** Alles, was nur zu diesem Bildschirm gehört. */
export function discardDesk(storage: Storage, n: number): void {
  if (n < 2) return;
  for (const base of [WORKSPACE_KEY, "ancientvoid.listCollapsed", "ancientvoid.sidebarMinimized"]) storage.removeItem(deskKey(base, n));
}

/** Welche Session auf welchem anderen, offenen Bildschirm zu sehen ist. */
export function sessionsElsewhere(storage: Pick<Storage, "getItem">, live: readonly number[], self: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of live) {
    if (n === self) continue;
    for (const ref of visibleTiles(readDesk(storage, n))) if (isSessionTile(ref) && !out.has(sessionKey(ref))) out.set(sessionKey(ref), n);
  }
  return out;
}

export interface DeskSwap {
  to: number;
  want: { sessionId: string; hostId?: string };
  give: TileRef | null;
}

/**
 * Was die anderen Bildschirme nach einem Wechsel hier tun sollen: jede neu gezeigte Session, die dort liegt, geben sie ab
 * und bekommen dafür, was hier aus dem Fenster fiel. Hier steht die Session da schon — antwortet niemand, ist sie kurz
 * doppelt zu sehen und nie weg (PM128-13).
 */
export function swapsAfter(before: Workspace, after: Workspace, elsewhere: ReadonlyMap<string, number>): DeskSwap[] {
  const keys = (tiles: readonly (TileRef | null)[]) => new Set(tiles.filter(isSessionTile).map(sessionKey));
  // Ein größeres Layout deckt nur wieder auf, was hier schon lag — das nimmt keinem anderen Bildschirm etwas weg.
  const had = keys(before.layout === after.layout ? visibleTiles(before) : before.slots);
  const kept = keys(after.slots);
  const dropped = visibleTiles(before).filter((ref): ref is TileRef => isSessionTile(ref) && !kept.has(sessionKey(ref)));
  const out: DeskSwap[] = [];
  for (const ref of visibleTiles(after)) {
    if (!isSessionTile(ref) || had.has(sessionKey(ref))) continue;
    const to = elsewhere.get(sessionKey(ref));
    if (to === undefined) continue;
    out.push({ to, want: { sessionId: ref.sessionId, ...(ref.hostId ? { hostId: ref.hostId } : {}) }, give: dropped.shift() ?? null });
  }
  return out;
}

/** Die andere Seite: Session hergeben, das Fenster mit dem Gegenstück füllen. Unbekannte Wünsche ändern nichts. */
export function giveAway(ws: Workspace, want: { sessionId: string; hostId?: string }, give: TileRef | null): Workspace {
  const at = ws.slots.findIndex((ref) => isSessionTile(ref) && sessionKey(ref) === sessionKey(want));
  if (at < 0) return ws;
  const known = give !== null && ws.slots.some((ref) => isSessionTile(ref) && sessionKey(ref) === sessionKey(give));
  if (!give || known) return closeTile(ws, at);
  const slots = [...ws.slots];
  slots[at] = give;
  return { ...ws, slots };
}

/**
 * „In die App zurück“ aus einem eigenen Fenster: genau ein Bildschirm nimmt die Session, sonst stünde sie auf allen.
 * Vorrang hat, wer sie abgelöst hat; ist der zu, der offene mit der kleinsten Nummer.
 */
export function takesReturn(self: number, mine: boolean, others: readonly { desk: number; detached: boolean }[]): boolean {
  if (mine) return true;
  return !others.some((o) => o.detached) && others.every((o) => self <= o.desk);
}
