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
 * Stopp-Funktion für die Signale (BUG-0398): das erste Signal startet `stopAll`, jedes weitere
 * meldet sich nur — vorher liefen zwei Stopps parallel, schlossen dieselbe DB zweimal und
 * beendeten den Hub mit Exit 1. Alle Aufrufer bekommen dasselbe Versprechen.
 */
export function shutdownOnce(
  items: readonly Stoppable[],
  info: (msg: string, fields?: Record<string, unknown>) => void,
): (signal: string) => Promise<void> {
  let stopping: Promise<void> | undefined;
  return (signal) => {
    if (stopping) {
      info("shutting down — Stopp läuft bereits", { signal });
      return stopping;
    }
    info("shutting down", { signal });
    stopping = stopAll(items);
    return stopping;
  };
}

/** Frist fürs Schließen beim Stopp: Erreichbare Peers antworten in Millisekunden. */
const CLOSE_FRIST_MS = 2_000;

type Warn = (msg: string, fields?: Record<string, unknown>) => void;

/**
 * Schluss der Stopp-Liste (BUG-0374). `stopAll` läuft die Liste rückwärts: zuerst schließt die
 * App (`http` — Routen, Sockets, ihre Timer), danach die Datenbank (`db`). Nur als Paar — so
 * kommt die DB nie vor der App zum Stehen.
 */
export function httpThenDb(app: FastifyInstance, closeDb: () => void, warn: Warn): Stoppable[] {
  return [{ name: "db", stop: closeDb }, closeBounded("http", () => app.close(), warn)];
}

/**
 * Stopp-Schritt `name` (BUG-0374, BUG-0376): schließt, was `close()` schließt, höchstens aber
 * `fristMs` lang (standardmäßig `CLOSE_FRIST_MS`). Ein stummer Peer — Handy im Standby,
 * VPN-Wechsel, ein Gegen-Hub, der nichts mehr liest — beantwortet den Close-Frame nicht und
 * hielte das Schließen 30 s (ws-Close-Timeout); nach der Frist geht der Stopp weiter, der
 * Prozess-Exit beendet den Rest. Auch ein Fehler beim Schließen hält den Stopp nicht auf —
 * `warn` meldet beides, die Frist unter ihrem Wert.
 */
export function closeBounded(
  name: string,
  close: () => Promise<void> | void | undefined,
  warn: Warn,
  fristMs: number = CLOSE_FRIST_MS,
): Stoppable {
  return {
    name,
    stop: async () => {
      const closing = Promise.resolve()
        .then(close)
        .catch((err: unknown) =>
          warn(`${name}: Fehler beim Schließen — der Stopp geht weiter`, {
            err: err instanceof Error ? err.message : String(err),
          }),
        );
      if (!(await settledWithin(closing, fristMs))) {
        warn(`${name}: nicht innerhalb der Frist geschlossen — der Stopp geht weiter`, { fristMs });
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
