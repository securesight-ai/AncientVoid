/**
 * Composition-Lebenszyklus (ADR-0146 / EPIC-P101 §3.8 D8).
 * Start vorwärts, Stopp rückwärts — Reihenfolge steuert main.ts via startAll/stopAll.
 */

import type { FastifyInstance } from "fastify";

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

/**
 * Stopp-Schritt „http" (BUG-0374): schließt die App — Routen, Sockets und ihre Timer — höchstens
 * aber `fristMs` lang. Ein stummer Peer (Handy im Standby, VPN-Wechsel) beantwortet den
 * Close-Frame nicht und hielte `close()` 30 s (ws-Close-Timeout); nach der Frist geht der Stopp
 * weiter, der Prozess-Exit beendet den Rest. Auch ein Fehler beim Schließen hält den Stopp nicht
 * auf — `warn` meldet beides.
 */
export function httpStop(
  app: FastifyInstance,
  fristMs: number,
  warn: (msg: string, fields?: Record<string, unknown>) => void,
): Stoppable {
  return {
    name: "http",
    stop: async () => {
      const closing = app.close().catch((err: unknown) =>
        warn("http: Schließen der App meldete einen Fehler — der Stopp geht weiter", {
          err: err instanceof Error ? err.message : String(err),
        }),
      );
      if (!(await settledWithin(closing, fristMs))) {
        warn("http: App schloss nicht innerhalb der Frist — der Stopp geht weiter", { fristMs });
      }
    },
  };
}

/** `true`, wenn der Vorgang vor der Frist endete (wie auch immer), `false` bei Fristablauf. */
function settledWithin(vorgang: Promise<unknown>, fristMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const frist = setTimeout(() => resolve(false), fristMs);
    const settled = () => {
      clearTimeout(frist);
      resolve(true);
    };
    vorgang.then(settled, settled);
  });
}
