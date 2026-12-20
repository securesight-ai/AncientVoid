/**
 * EPIC-P96 T96.14 S4: der periodische technische Tick (Konzept §5.1) — kein LLM, ein Lauf zurzeit.
 * Wie `DarkTriggers`: der nächste Tick wird erst nach dem Ende des vorigen geplant, der Timer ist `unref`.
 */
export interface FabricTickerDeps {
  /** Ein Durchgang über alle Projekte; wirft nie (Fehler zählt der Dienst). */
  run(at: string): { projects: number; promoted: number; errors: number };
  seconds(): number;
  log?: (line: string) => void;
}

export class FabricTicker {
  private readonly deps: FabricTickerDeps;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;

  constructor(deps: FabricTickerDeps) {
    this.deps = deps;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.step();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Ein Durchgang jetzt (Tests, Neustart-Nachholen); fängt jeden Fehler. */
  runOnce(): void {
    try {
      const result = this.deps.run(new Date().toISOString());
      if (result.promoted > 0 || result.errors > 0) {
        this.deps.log?.(`fabric tick: ${result.projects} Projekt(e), ${result.promoted} bereit, ${result.errors} Fehler`);
      }
    } catch (err) {
      this.deps.log?.(`fabric tick gescheitert: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private step(): void {
    if (this.stopped) return;
    this.runOnce();
    if (this.stopped) return;
    this.timer = setTimeout(() => this.step(), Math.max(1, this.deps.seconds()) * 1_000);
    this.timer.unref?.();
  }
}
