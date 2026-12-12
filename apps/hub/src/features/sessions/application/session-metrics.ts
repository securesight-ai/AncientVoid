/**
 * EPIC-P112 T112.47 — Gruppe Q (Auswertung/Origin), ohne extends.
 */
import {
  EVAL_COMPLETE_EVENT,
  EvalResult,
  type EvalRunInput,
  type SessionRecord,
} from "@ancientvoid/contracts";
import { originFromPrompt, type LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators, SessionsDb } from "./ports.ts";

export interface SessionMetricsDeps {
  db: SessionsDb;
  store: EventLog;
  live: Map<string, LiveSession>;
  recordingEvaluations: Set<string>;
  collaborators: SessionCollaborators;
  list: () => SessionRecord[];
  get: (sessionId: string) => SessionRecord | undefined;
  openStopped: (sessionId: string) => LiveSession | undefined;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
}

export class SessionMetrics {
  private readonly deps: SessionMetricsDeps;
  private readonly originScan = new Map<string, number>();
  private readonly evaluationScan = new Map<string, EvalResult | null>();

  constructor(deps: SessionMetricsDeps) {
    this.deps = deps;
  }

  /** Lazily project the original input for sessions recorded before P90. */
  async sessionOrigin(record: SessionRecord): Promise<string | null> {
    if (record.originIntent || record.handoverFrom || record.lastSeq === 0) return record.originIntent ?? null;
    let cursor = this.originScan.get(record.id) ?? 0;
    while (cursor < record.lastSeq) {
      const events = await this.deps.store.tail(record.id, cursor, 200);
      if (events.length === 0) break;
      for (const event of events) {
        if (event.type !== "user") continue;
        const text = typeof event.payload.text === "string" ? event.payload.text : event.blobRef ? event.summary : "";
        const origin = originFromPrompt(text);
        if (!origin) continue;
        this.deps.db.prepare("UPDATE sessions SET origin_intent = ? WHERE id = ? AND origin_intent IS NULL").run(origin, record.id);
        this.originScan.delete(record.id);
        const saved = this.deps.get(record.id)?.originIntent ?? origin;
        const live = this.deps.live.get(record.id);
        if (live) live.record.originIntent ??= saved;
        return saved;
      }
      cursor = events.at(-1)!.seq;
    }
    if (cursor > 0) {
      if (this.originScan.size >= 128) this.originScan.delete(this.originScan.keys().next().value!);
      this.originScan.set(record.id, cursor);
    }
    return null;
  }

  evaluation(sessionId: string): Promise<EvalResult | null> {
    return this.deps.collaborators.runs.readEvaluation(this.deps.store, sessionId);
  }

  async listEvaluations(): Promise<EvalResult[]> {
    const stopped = this.deps.list().filter((record) => record.status === "stopped");
    const todo = stopped.filter((record) => !this.evaluationScan.has(record.id));
    for (let index = 0; index < todo.length; index += 8) {
      await Promise.all(
        todo.slice(index, index + 8).map(async (record) => {
          this.evaluationScan.set(record.id, await this.deps.collaborators.runs.readEvaluation(this.deps.store, record.id));
        }),
      );
    }
    return stopped.flatMap((record) => this.evaluationScan.get(record.id) ?? []);
  }

  async recordEvaluation(sessionId: string, input: EvalRunInput): Promise<EvalResult> {
    if (input.phases.at(-1)?.sessionId !== sessionId) throw new Error("Evaluation must be recorded on the build session");
    if (this.deps.recordingEvaluations.has(sessionId)) throw new Error("Evaluation write in progress; retry");
    this.deps.recordingEvaluations.add(sessionId);
    try {
      const existing = await this.evaluation(sessionId);
      if (existing) {
        if (JSON.stringify(existing.input) !== JSON.stringify(input)) throw new Error("Session already has a different evaluation");
        await this.deps.store.flush(sessionId);
        return existing;
      }
      const phases = await Promise.all(
        input.phases.map(async (phase) => {
          const record = this.deps.get(phase.sessionId);
          if (!record || record.status !== "stopped") throw new Error("Evaluation phases must be stopped before recording");
          return this.deps.collaborators.runs.measureEvaluationPhase(phase, record, await this.deps.store.replay(record.id), input.outcome);
        }),
      );
      if (phases[0] && phases[1] && phases[0].endedAt > phases[1].startedAt) {
        throw new Error("Evaluation plan must finish before the build begins");
      }
      const session = this.deps.live.get(sessionId) ?? this.deps.openStopped(sessionId);
      if (!session || session.record.status !== "stopped") throw new Error("Evaluation build session is unavailable");
      const result = EvalResult.parse({ input, recordedAt: new Date().toISOString(), phases });
      await this.deps.emitSystem(session, EVAL_COMPLETE_EVENT, { result });
      this.evaluationScan.set(sessionId, result);
      await this.deps.store.flush(sessionId);
      return result;
    } finally {
      this.deps.recordingEvaluations.delete(sessionId);
    }
  }
}
