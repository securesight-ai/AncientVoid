/** Eine Antwort von irgendeiner Quelle: Fällt eine aus oder trödelt sie, springt die nächste ein. */
export interface FirstAnswerOptions {
  /** So lange darf eine Quelle allein nachdenken, dann läuft die nächste mit. */
  patienceMs: number;
  /** Danach gilt sie als ausgefallen. */
  timeoutMs: number;
  failed: (source: string, error: unknown) => void;
}

/** Die erste gelungene Antwort, `null`, wenn keine gelingt. Auch eine Quelle, die den Abbruch überhört, hält nichts auf. */
export function firstAnswer<S extends { id: string }, T>(sources: readonly S[], ask: (source: S, signal: AbortSignal) => Promise<T>, options: FirstAnswerOptions): Promise<T | null> {
  return new Promise((resolve) => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const done = new AbortController();
    let started = 0;
    let running = 0;
    const after = (ms: number, run: () => void): void => void timers.add(setTimeout(run, ms));
    const finish = (value: T | null): void => {
      for (const timer of timers) clearTimeout(timer);
      done.abort();
      resolve(value);
    };
    const next = (): void => {
      const source = sources[started];
      if (!source) {
        if (running === 0) finish(null);
        return;
      }
      const nth = (started += 1);
      running += 1;
      let open = true;
      const failed = (error: unknown): void => {
        if (!open || done.signal.aborted) return;
        open = false;
        running -= 1;
        options.failed(source.id, error);
        // Läuft die nächste schon mit, weil diese getrödelt hat, wird keine übersprungen.
        if (started === nth || running === 0) next();
      };
      after(options.patienceMs, () => { if (open && started === nth) next(); });
      after(options.timeoutMs, () => failed(new Error(`keine Antwort nach ${options.timeoutMs} ms`)));
      Promise.resolve().then(() => ask(source, done.signal)).then((value) => { if (open) finish(value); }, failed);
    };
    next();
  });
}
