import { WORK_STATE_NOT_MEASURED, type SessionRecord, type WorkState } from "@ancientvoid/contracts";

/** Je Session höchstens eine Messung in diesem Abstand, höchstens so viele gleichzeitig (K8). */
const INTERVAL_MS = 30_000;
const CONCURRENCY = 2;

type Measure = (session: Pick<SessionRecord, "id" | "project" | "worktreeSha">, workdir: string) => Promise<WorkState>;

/** Was die Liste vom Arbeitsstand liest — die Composition bindet die Git-Messung aus workspace. */
export interface WorkStateLookup {
  /** Der letzte Stand einer Session: ein reines Lesen, nie wartend. */
  get(sessionId: string): WorkState;
  /** Stößt die Messung veralteter Sessions an und kehrt sofort zurück. */
  refresh(): void;
}

interface Deps {
  now?: () => Date;
  intervalMs?: number;
  concurrency?: number;
  sessions(): readonly SessionRecord[];
  workdirOf(sessionId: string): string | undefined;
  measure: Measure;
}

interface Entry {
  state: WorkState;
  startedAt: number;
}

/**
 * EPIC-P123 T123.2 / ADR-0160: Arbeitsstand je Session — im Hintergrund gemessen, aus dem Speicher
 * gelesen. Nicht gespeichert (K7): Nach einem Neustart steht „noch nicht gemessen“, bis die erste
 * Messung eintrifft. Eine misslungene Messung lässt den letzten guten Wert mit ihrer Klasse stehen.
 */
export class SessionWorkStates implements WorkStateLookup {
  private readonly deps: Pick<Deps, "sessions" | "workdirOf" | "measure"> & { now: () => Date; intervalMs: number; concurrency: number };
  private readonly entries = new Map<string, Entry>();
  private readonly waiting: string[] = [];
  private readonly queued = new Set<string>();
  private running = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(deps: Deps) {
    this.deps = { ...deps, now: deps.now ?? (() => new Date()), intervalMs: deps.intervalMs ?? INTERVAL_MS, concurrency: deps.concurrency ?? CONCURRENCY };
  }

  get(sessionId: string): WorkState {
    return this.entries.get(sessionId)?.state ?? WORK_STATE_NOT_MEASURED;
  }

  refresh(): void {
    const now = this.deps.now().getTime();
    const live = new Set<string>();
    for (const record of this.deps.sessions()) {
      live.add(record.id);
      const entry = this.entries.get(record.id);
      if (record.archived || this.queued.has(record.id) || (entry !== undefined && now - entry.startedAt < this.deps.intervalMs)) continue;
      this.queued.add(record.id);
      this.waiting.push(record.id);
    }
    for (const id of this.entries.keys()) if (!live.has(id)) this.entries.delete(id);
    this.drain();
  }

  start(): void {
    this.refresh();
    this.timer = setInterval(() => this.refresh(), this.deps.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private drain(): void {
    while (this.running < this.deps.concurrency) {
      const id = this.waiting.shift();
      if (id === undefined) return;
      this.running += 1;
      void this.measure(id).finally(() => {
        this.running -= 1;
        this.queued.delete(id);
        this.drain();
      });
    }
  }

  private async measure(sessionId: string): Promise<void> {
    const record = this.deps.sessions().find((candidate) => candidate.id === sessionId);
    const workdir = record === undefined ? undefined : this.deps.workdirOf(sessionId);
    const previous = this.entries.get(sessionId)?.state;
    const state = record === undefined || workdir === undefined ? WORK_STATE_NOT_MEASURED : await this.deps.measure(record, workdir).catch((err: unknown) => this.failed(previous, err));
    if (record !== undefined) this.entries.set(sessionId, { state, startedAt: this.deps.now().getTime() });
  }

  /** Der letzte gute Wert bleibt und trägt die Klasse des Fehlers; ohne ihn heißt die Lage „Messung misslungen“. */
  private failed(previous: WorkState | undefined, err: unknown): WorkState {
    if (previous === undefined || previous.outcome === "unknown") return { ...WORK_STATE_NOT_MEASURED, reason: "measure-failed" };
    return { ...previous, staleError: err instanceof Error && "killed" in err && err.killed === true ? "timeout" : "failed" };
  }
}
