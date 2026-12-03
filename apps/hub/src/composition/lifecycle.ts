/**
 * Composition-Lebenszyklus (ADR-0146 / EPIC-P101 §3.8 D8).
 * Start vorwärts, Stopp rückwärts — Reihenfolge steuert main.ts via startAll/stopAll.
 */

export interface Startable {
  readonly name: string;
  start(): void | Promise<void>;
}

export interface Stoppable {
  readonly name: string;
  stop(): void | Promise<void>;
}

/** Startet alle Einträge in der gegebenen Reihenfolge. */
export async function startAll(items: readonly Startable[]): Promise<void> {
  for (const item of items) {
    await item.start();
  }
}

/** Stoppt alle Einträge in umgekehrter Reihenfolge. */
export async function stopAll(items: readonly Stoppable[]): Promise<void> {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    await items[i]!.stop();
  }
}
