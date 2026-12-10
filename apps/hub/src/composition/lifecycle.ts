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

/** Frist für das Schließen der App beim Stopp: Erreichbare Peers antworten in Millisekunden. */
const HTTP_CLOSE_FRIST_MS = 2_000;

type Warn = (msg: string, fields?: Record<string, unknown>) => void;

/**
 * Schluss der Stopp-Liste (BUG-0374). `stopAll` läuft die Liste rückwärts: zuerst schließt die
 * App (`http` — Routen, Sockets, ihre Timer), danach die Datenbank (`db`). Nur als Paar — so
 * kommt die DB nie vor der App zum Stehen.
 */
export function httpThenDb(app: FastifyInstance, closeDb: () => void, warn: Warn): Stoppable[] {
  return [{ name: "db", stop: closeDb }, httpStop(app, warn)];
}

/**
 * Schließt die App, höchstens aber `HTTP_CLOSE_FRIST_MS` lang. Ein stummer Peer (Handy im
 * Standby, VPN-Wechsel) beantwortet den Close-Frame nicht und hielte `close()` 30 s
 * (ws-Close-Timeout); nach der Frist geht der Stopp weiter, der Prozess-Exit beendet den Rest.
 * Auch ein Fehler beim Schließen hält den Stopp nicht auf — `warn` meldet beides.
 */
function httpStop(app: FastifyInstance, warn: Warn): Stoppable {
  return {
    name: "http",
    stop: async () => {
      const closing = app.close().catch((err: unknown) =>
        warn("http: Schließen der App meldete einen Fehler — der Stopp geht weiter", {
          err: err instanceof Error ? err.message : String(err),
        }),
      );
      if (!(await settledWithin(closing, HTTP_CLOSE_FRIST_MS))) {
        warn("http: App schloss nicht innerhalb der Frist — der Stopp geht weiter", { fristMs: HTTP_CLOSE_FRIST_MS });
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
