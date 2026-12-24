/** Grund eines Abbruchs, der kein Fehlschlag ist: ein neuerer Abruf hat diesen ersetzt. */
export const SUPERSEDED = "superseded";

/** Kleinster Abstand zwischen zwei Abrufen, auch wenn der letzte länger als der Takt gedauert hat. */
const MIN_GAP_MS = 500;

export interface PollLoop {
  start(): void;
  stop(): void;
  /** Sofort abrufen; läuft schon einer, zählt der. */
  now(): Promise<void>;
  /** Den laufenden Abruf verwerfen und sofort neu abrufen. */
  restart(): Promise<void>;
}

/**
 * Ein Abruf im Takt: nie zwei gleichzeitig, jeder mit Frist. Der nächste wird erst geplant, wenn dieser fertig ist.
 * Nennt `everyMs` keinen Takt (`null`), ruht die Schleife, bis `now` oder `restart` sie weckt.
 */
export function createPollLoop(run: (signal: AbortSignal) => Promise<void>, everyMs: () => number | null, deadlineMs: number): PollLoop {
  let alive = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: { abort: AbortController; done: Promise<void> } | null = null;

  const drop = () => {
    clearTimeout(timer);
    current?.abort.abort(SUPERSEDED);
    current = null;
  };
  const now = (): Promise<void> => {
    if (!alive) return Promise.resolve();
    if (current) return current.done;
    clearTimeout(timer);
    const startedAt = Date.now();
    const mine = { abort: new AbortController(), done: Promise.resolve() };
    current = mine;
    const deadline = setTimeout(() => mine.abort.abort(new Error("timeout")), deadlineMs);
    mine.done = run(mine.abort.signal)
      .catch(() => undefined)
      .then(() => {
        clearTimeout(deadline);
        if (current !== mine) return;
        current = null;
        const pace = everyMs();
        if (pace === null) return;
        timer = setTimeout(() => {
          if (everyMs() !== null) void now();
        }, Math.max(MIN_GAP_MS, pace - (Date.now() - startedAt)));
      });
    return mine.done;
  };

  return {
    start() {
      alive = true;
      void now();
    },
    stop() {
      alive = false;
      drop();
    },
    now,
    restart() {
      drop();
      return now();
    },
  };
}
