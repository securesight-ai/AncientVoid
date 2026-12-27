import { type Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

/**
 * EPIC-P117 T117.22 (K10, Erkenntnis 6 der P117-Retro): eine Fläche offline öffnen — Übersicht mit
 * Kartenmenü, Session, Dialog — braucht den Service Worker; nur er antwortet ohne Verbindung auf ein
 * API-Lesen mit der zuletzt gespeicherten Projektion. Die E2E-Konfiguration blockiert ihn, eine Suite
 * gibt ihn mit `test.use({ serviceWorkers: "allow" })` frei (Muster: `workspace.spec.ts`, „Offline (K10, T8.2)“).
 * Gewartet wird hier überall auf den Stand im Browser, nie auf eine Frist.
 */

interface SavedTail {
  at: string;
  events: Array<{ seq: number; ts?: string; type: string; payload: { kind?: unknown } }>;
}

interface DeviceState {
  /** Der Verlauf, den die PWA zum Offline-Lesen der Session gespeichert hat. */
  tail: SavedTail | null;
  /** Hat dieses Gerät die Session bis zu ihrem gespeicherten letzten Ereignis gelesen? */
  seen: boolean;
}

// Die drei folgenden Funktionen laufen im Browser: kein Zugriff auf dieses Modul, nur auf ihre Argumente.

function readDevice(sessionId: string): DeviceState {
  const store = globalThis as unknown as { localStorage: { getItem(key: string): string | null } };
  const raw = store.localStorage.getItem(`ancientvoid.tail.local.${sessionId}`);
  const tail = raw ? (JSON.parse(raw) as SavedTail) : null;
  const last = tail?.events.at(-1)?.seq;
  const seen = JSON.parse(store.localStorage.getItem("ancientvoid.seen") ?? "{}") as Record<string, number>;
  return { tail, seen: last !== undefined && Object.entries(seen).some(([key, seq]) => key.endsWith(`:${sessionId}`) && seq >= last) };
}

/** Die API-Wege unter `wanted`, die noch in keinem Cache des Service Workers liegen. */
async function missingFromCaches(wanted: string[]): Promise<string[]> {
  const store = globalThis as unknown as { caches: { keys(): Promise<string[]>; open(name: string): Promise<{ keys(): Promise<Array<{ url: string }>> }> } };
  const stored = new Set<string>();
  for (const name of await store.caches.keys()) {
    for (const req of await (await store.caches.open(name)).keys()) stored.add(new URL(req.url).pathname);
  }
  return wanted.filter((path) => !stored.has(path));
}

function hasController(): boolean {
  return (globalThis as unknown as { navigator: { serviceWorker: { controller: unknown } } }).navigator.serviceWorker.controller !== null;
}

function clock(iso: string): string {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
}

/**
 * `app` hat die App geladen, bevor der Worker lief — erst nach einem Neuladen führt er jede Anfrage der Seite.
 * Sein Cache füllt sich erst mit den Lesungen danach.
 */
export async function underServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const nav = globalThis as unknown as { navigator: { serviceWorker: { ready: Promise<unknown> } } };
    await nav.navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(hasController), "die Seite wird vom Service Worker geführt").toBe(true);
}

/** Wartet, bis der Service Worker die genannten API-Wege gespeichert hat — offline liefert er genau diese. */
export async function apiCached(page: Page, paths: string[]): Promise<void> {
  await expect.poll(() => page.evaluate(missingFromCaches, paths), "Service-Worker-Cache").toEqual([]);
}

/**
 * Was das Gerät zum Offline-Öffnen der Session braucht: den Verlauf mitsamt dem Ereignis `kind` (die PWA
 * schreibt ihn eine Sekunde nach dem letzten Ereignis, und nur solange die Session offen ist) und den
 * Lesezeiger — ohne ihn steht die Karte unter „Du bist dran“, mit ihm im zugeklappten „Ruhig“ (`openQuiet`).
 */
export async function storedOnDevice(page: Page, id: string, kind: string): Promise<void> {
  await expect.poll(async () => (await page.evaluate(readDevice, id)).tail?.events.some((e: SavedTail["events"][number]) => e.payload.kind === kind) ?? false, `Verlauf mit ${kind} gespeichert`).toBe(true);
  await expect.poll(async () => (await page.evaluate(readDevice, id)).seen, "Lesezeiger gespeichert").toBe(true);
}

/** Die Hub-Zeit des jüngsten Ereignisses, das das Gerät von der Session gespeichert hat. */
export async function lastSavedEventTime(page: Page, id: string): Promise<string> {
  const ts = (await page.evaluate(readDevice, id)).tail?.events.at(-1)?.ts;
  if (ts === undefined) throw new Error(`kein gespeicherter Verlauf mit Zeit für ${id}`);
  return ts;
}

/** Die Uhrzeit, unter der die PWA eine Hub-Zeit zeigt — im Browser gerechnet, also in seiner Zone. */
export function clockOf(page: Page, ts: string): Promise<string> {
  return page.evaluate(clock, ts);
}
