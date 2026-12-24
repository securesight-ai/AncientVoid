import { WORK_STATE_NOT_MEASURED, type PullRequestState, type SessionRecord, type WorkState } from "@ancientvoid/contracts";

/**
 * EPIC-P123 T123.2 (ADR-0160) und T123.3 (ADR-0163): Hintergrundsampler je Session — im Hintergrund gemessen,
 * aus dem Speicher gelesen, nie wartend. Nicht gespeichert (K7): Nach einem Neustart steht der Anfangswert,
 * bis die erste Messung eintrifft. Eine misslungene Messung lässt den letzten guten Wert mit ihrer Klasse stehen.
 */

/** Je Session höchstens eine Messung in diesem Abstand, höchstens so viele gleichzeitig (K8). */
const INTERVAL_MS = 30_000;
const CONCURRENCY = 2;

/** Was die Liste von einer Messung liest — die Composition bindet den Messweg. */
interface SessionSampleLookup<T> {
  /** Der letzte Stand einer Session: ein reines Lesen, nie wartend. */
  get(sessionId: string): T;
  /** Stößt die Messung veralteter Sessions an und kehrt sofort zurück. */
  refresh(): void;
}

export type WorkStateLookup = SessionSampleLookup<WorkState>;
export type PullRequestLookup = SessionSampleLookup<PullRequestState>;

interface SamplerDeps<T> {
  now?: () => Date;
  intervalMs?: number;
  concurrency?: number;
  sessions(): readonly SessionRecord[];
  workdirOf(sessionId: string): string | undefined;
  /** Wert einer Session, die noch nie gemessen wurde oder keinen Arbeitsordner hat. */
  initial: T;
  measure(session: Pick<SessionRecord, "id" | "project" | "worktreeSha">, workdir: string): Promise<T>;
  /** Aus einer misslungenen Messung: der letzte gute Wert bleibt und trägt ihre Klasse. */
  failed(previous: T | undefined, err: unknown): T;
}

interface Entry {
  state: unknown;
  startedAt: number;
}

export class SessionSampler<T> implements SessionSampleLookup<T> {
  private readonly deps: Pick<SamplerDeps<T>, "sessions" | "workdirOf" | "measure" | "failed"> & { now: () => Date; intervalMs: number; concurrency: number };
  private readonly initial: T;
  private readonly entries = new Map<string, Entry>();
  private readonly waiting: string[] = [];
  private readonly queued = new Set<string>();
  private running = 0;
  private timer: NodeJS.Timeout | undefined;
  // Nach `stop()` startet nichts mehr: eine fertig gewordene Messung speichert ihr Ergebnis nicht mehr.
  private stopped = false;

  constructor(deps: SamplerDeps<T>) {
    const { initial, now, intervalMs, concurrency, ...rest } = deps;
    this.initial = initial;
    this.deps = { ...rest, now: now ?? (() => new Date()), intervalMs: intervalMs ?? INTERVAL_MS, concurrency: concurrency ?? CONCURRENCY };
  }

  get(sessionId: string): T {
    return (this.entries.get(sessionId)?.state as T | undefined) ?? this.initial;
  }

  refresh(): void {
    if (this.stopped) return;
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
    this.stopped = false;
    this.refresh();
    this.timer = setInterval(() => this.refresh(), this.deps.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = undefined;
    this.waiting.length = 0;
    this.queued.clear();
  }

  private drain(): void {
    if (this.stopped) return;
    while (this.running < this.deps.concurrency) {
      const id = this.waiting.shift();
      if (id === undefined) return;
      this.running += 1;
      void this.sample(id).finally(() => {
        this.running -= 1;
        this.queued.delete(id);
        this.drain();
      });
    }
  }

  /** Der ganze Messweg unter einem Fang: auch das Lesen der Sessions kann scheitern (Datenbank zu) — nie eine unbehandelte Ablehnung. */
  private async sample(sessionId: string): Promise<void> {
    const previous = this.entries.get(sessionId)?.state as T | undefined;
    const state = await this.read(sessionId).catch((err: unknown) => this.deps.failed(previous, err));
    if (!this.stopped) this.entries.set(sessionId, { state, startedAt: this.deps.now().getTime() });
  }

  private async read(sessionId: string): Promise<T> {
    const record = this.deps.sessions().find((candidate) => candidate.id === sessionId);
    const workdir = record === undefined ? undefined : this.deps.workdirOf(sessionId);
    const previous = this.entries.get(sessionId)?.state as T | undefined;
    const state = record === undefined || workdir === undefined ? this.initial : await this.deps.measure(record, workdir).catch((err: unknown) => this.deps.failed(previous, err));
    return state;
  }
}

/** Arbeitsstand: ohne früheren Wert heißt eine misslungene Messung „unbekannt, Messung misslungen“, nie 0. */
export function failedWorkState(previous: WorkState | undefined, err: unknown): WorkState {
  if (previous === undefined || previous.outcome === "unknown") return { ...WORK_STATE_NOT_MEASURED, reason: "measure-failed" };
  return { ...previous, staleError: err instanceof Error && "killed" in err && err.killed === true ? "timeout" : "failed" };
}

/** PR-Zustand: ohne früheren Wert heißt eine misslungene Messung „unbekannt“ mit der Klasse des Fehlers, nie „kein PR“. */
export function failedPullRequest(previous: PullRequestState | undefined, err: unknown): PullRequestState {
  // Den Weg zur Forge fängt der Leser selbst ab; hier landet nur, was davor scheiterte.
  const error = err instanceof Error && "killed" in err && err.killed === true ? "timeout" : "failed";
  if (previous === undefined || previous.outcome === "unknown") return { outcome: "unknown", number: null, title: null, error, ci: null, measuredAt: null };
  return { ...previous, error };
}
