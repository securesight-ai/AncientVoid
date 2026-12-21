/**
 * EPIC-P96 T96.14 S4: der periodische technische Tick (Konzept §5.1) — kein LLM, ein Lauf zurzeit.
 * Wie `DarkTriggers`: der nächste Tick wird erst nach dem Ende des vorigen geplant, der Timer ist `unref`.
 */
export interface FabricTickerDeps {
  /** Ein Durchgang über alle Projekte; wirft nie (Fehler zählt der Dienst). */
  run(at: string): Promise<{ projects: number; promoted: number; errors: number; started?: number }>;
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
  async runOnce(): Promise<void> {
    try {
      const result = await this.deps.run(new Date().toISOString());
      if (result.promoted > 0 || result.errors > 0 || (result.started ?? 0) > 0) {
        this.deps.log?.(`fabric tick: ${result.projects} Projekt(e), ${result.promoted} bereit, ${result.started ?? 0} gestartet, ${result.errors} Fehler`);
      }
    } catch (err) {
      this.deps.log?.(`fabric tick gescheitert: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private step(): void {
    if (this.stopped) return;
    void this.runOnce().then(() => {
      if (this.stopped) return;
      // Nach dem Ende des Durchgangs: nie überlappend.
      this.timer = setTimeout(() => this.step(), Math.max(1, this.deps.seconds()) * 1_000);
      this.timer.unref?.();
    });
  }
}
