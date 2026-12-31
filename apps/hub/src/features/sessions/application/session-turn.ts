/**
 * EPIC-P112 T112.52 — Adapter-Zug / Worker-Lifecycle (Gruppe L Rest + Context-Bindung).
 */
import type {
  AdapterContext,
  Ack,
  ActivityReport,
  EmittedEvent,
  EmittedStreamFrame,
  HubLogger,
  SessionRecord,
  ToolPermissionAnswer,
  ToolPermissionRequest,
  WorkerProcess,
  WorkerRunner,
} from "@ancientvoid/contracts";
import { TURN_END_SETTLE_MS, type LiveSession } from "../domain/session-state.ts";
import { closeActivity } from "../domain/activity-register.ts";
import type { AdapterContextFactory, EventLog } from "./ports.ts";
import type { ToolPermissions } from "./tool-permissions.ts";
import { createDefaultAdapterContext } from "./adapter-context.ts";
import type { PlanGuard } from "./plan-guard.ts";
import type { SessionActivities } from "./session-activity.ts";
import type { SessionInterruption } from "./session-interruption.ts";
import type { SessionSteer } from "./session-steer.ts";

export interface SessionTurnDeps {
  logger: HubLogger;
  store: EventLog;
  runner: WorkerRunner;
  tools: ToolPermissions | undefined;
  automaticCompaction: () => boolean;
  injectedMakeContext: AdapterContextFactory | undefined;
  shuttingDown: () => boolean;
  activityTracker: SessionActivities;
  planGuard: PlanGuard;
  interruption: SessionInterruption;
  persist: (record: SessionRecord) => void;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  handleEmitFailure: (session: LiveSession, event: EmittedEvent, err: unknown) => Promise<void>;
  publishFrame: (session: LiveSession, frame: EmittedStreamFrame) => void;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  setStatus: (session: LiveSession, status: LiveSession["record"]["status"]) => Promise<void>;
  canDrain: (session: LiveSession) => boolean;
  scheduleDrain: (sessionId: string) => void;
  getSteerUC: () => SessionSteer;
}

export class SessionTurn {
  private readonly deps: SessionTurnDeps;

  constructor(deps: SessionTurnDeps) {
    this.deps = deps;
  }

  makeContext(session: LiveSession): AdapterContext {
    if (this.deps.injectedMakeContext) return this.deps.injectedMakeContext(session);
    return this.defaultMakeContext(session);
  }

  /** Default AdapterContext — Composition kann makeContext injizieren (T106.64). */
  defaultMakeContext(session: LiveSession): AdapterContext {
    return createDefaultAdapterContext({
      session,
      logger: this.deps.logger,
      store: this.deps.store,
      runner: this.deps.runner,
      tools: this.deps.tools,
      automaticCompaction: this.deps.automaticCompaction,
      shuttingDown: () => this.deps.shuttingDown(),
      persist: (record) => this.deps.persist(record),
      emitEvents: (s, events) => this.deps.emitEvents(s, events),
      handleEmitFailure: (s, event, err) => this.deps.handleEmitFailure(s, event, err),
      publishFrame: (s, frame) => this.deps.publishFrame(s, frame),
      trackPersistentWorker: (s, proc, signal) => this.trackPersistentWorker(s, proc, signal),
      trackTurn: (s, proc) => this.trackTurn(s, proc),
      queueLifecycle: (s, signal, work) => this.queueLifecycle(s, signal, work),
      adapterTurn: (s, state) => this.adapterTurn(s, state),
      recordActivity: (s, activity, source) => this.deps.activityTracker.record(s, activity, source),
      emitSystem: (s, kind, payload) => this.deps.emitSystem(s, kind, payload),
      interruptSession: (s, reason) => this.deps.interruption.interrupt(s, reason),
      awaitToolPermission: (s, req, signal) => this.awaitToolPermission(s, req, signal),
    });
  }

  /**
   * T5.4 / ADR-0013: every CLI adapter runs one worker process per turn, and
   * every worker is spawned through this context. A new worker makes the
   * session `working`; the last one exiting cleanly makes it `idle` (between
   * turns). A failed exit leaves the status to the adapter/heartbeat path.
   */
  /** ADR-0013 Nachtrag: turns reported by an adapter with a persistent worker. */
  async adapterTurn(session: LiveSession, state: "working" | "idle"): Promise<void> {
    if (state === "working") {
      session.mainTurnIdle = false;
      await this.deps.emitSystem(session, "session.main_turn_start", {});
      if (session.record.status === "starting" || session.record.status === "idle" || session.record.status === "error") {
        await this.deps.setStatus(session, "working");
      }
      return;
    }
    // ADR-0076: das Hauptzugende wird zuerst journalisiert — turnActive und
    // promptloses Resume richten sich nach ihm, auch wenn Arbeit offen bleibt.
    if (!session.mainTurnIdle) {
      session.mainTurnIdle = true;
      await this.deps.emitSystem(session, "session.main_turn_end", {});
    }
    await this.dropOrphanedTools(session);
    // ADR-0074 (BUG-0155): Zugende ≠ Arbeitsende — offene Aktivitäten halten
    // die Session ehrlich auf working; statt turn_end steht die Ausnahme im Strom.
    if (session.activities.size > 0) {
      await this.deps.emitSystem(session, "session.activity_pending", {
        open: [...session.activities.values()].map((a) => a.label),
      });
      if (this.deps.canDrain(session)) this.deps.scheduleDrain(session.record.id);
      return;
    }
    if (session.record.status !== "working") return;
    if (session.turnFailed) {
      await this.deps.interruption.interrupt(session, "adapter_down");
      return;
    }
    // ADR-0181: Offene Punkte klärt der Agent, bevor der Zug als beendet gilt — sonst meldet das Handy „fertig“ mit offener Liste.
    if (await this.deps.planGuard.holdsTurnEnd(session)) return;
    await this.deps.setStatus(session, "idle");
    await this.deps.emitSystem(session, "session.turn_end", { code: 0 });
  }

  /** BUG-0209: Ein Werkzeugaufruf gehört zu einem Zug. Steht er nach dem Hauptzugende
   * noch offen im Register, hat sein terminales Update nie den Hub erreicht (abgebrochener
   * oder verlorener Aufruf) — ohne dieses Schließen blieb die Session für immer `working`.
   * Subagenten (`task:`/`agent:`) und externe Jobs dürfen den Zug überleben und bleiben. */
  async dropOrphanedTools(session: LiveSession): Promise<void> {
    for (const [id, work] of [...session.activities]) {
      if (work.source !== "provider" || !id.startsWith("tool:")) continue;
      const endedAt = closeActivity(session, id, 0, new Date().toISOString())?.endedAt;
      if (!endedAt) continue;
      await this.deps.emitSystem(session, "session.activity_end", { id, code: 0, orphaned: true, endedAt });
    }
  }

  queueLifecycle(session: LiveSession, signal: AbortSignal, work: () => Promise<unknown>): void {
    session.lifecycle = (session.lifecycle ?? Promise.resolve()).then(async () => {
      if (!signal.aborted && !this.deps.shuttingDown()) await work();
    }).catch((err) =>
      this.deps.handleEmitFailure(
        session,
        { type: "error", summary: "Session-Lebenszyklus fehlgeschlagen", payload: { kind: "session.lifecycle_failed" } },
        err,
      ),
    );
  }

  activity(sessionId: string, activity: ActivityReport): Promise<Ack> {
    return this.deps.getSteerUC().activity(sessionId, activity);
  }

  /** ADR-0074 (BUG-0155): extern registrierte Aktivität (Job, Subagent,
   * Watcher). Explizit — der Hub rät nie aus Assistant-Text oder Prozessen. */
  registerActivity(sessionId: string, label: string, source = "external"): Promise<{ id: string } | null> {
    return this.deps.getSteerUC().registerActivity(sessionId, label, source);
  }

  /** ADR-0074: Ende einer Aktivität. Die letzte beendete Aktivität einer
   * arbeitenden Session ohne Zug-Prozesse schließt den Lauf (idle + turn_end). */
  endActivity(sessionId: string, id: string, code = 0): Promise<boolean> {
    return this.deps.getSteerUC().endActivity(sessionId, id, code);
  }

  /** T7.2: an in-process adapter waits for the phone's decision. */
  async awaitToolPermission(
    session: LiveSession,
    req: ToolPermissionRequest,
    signal: AbortSignal,
  ): Promise<ToolPermissionAnswer> {
    const tools = this.deps.tools!;
    const asked = await tools.request(session.record.id, req);
    if (!asked.ok) return { behavior: "deny", message: `Freigabe nicht möglich (${asked.detail}) — nicht ausgeführt.` };
    for (;;) {
      if (signal.aborted) return { behavior: "deny", message: "Session beendet — nicht ausgeführt." };
      const poll = await tools.poll(session.record.id, asked.id);
      if (!poll) return { behavior: "deny", message: "Anfrage nicht mehr bekannt — nicht ausgeführt." };
      if (poll.state === "answered") return poll.answer;
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  async trackTurn(session: LiveSession, proc: WorkerProcess): Promise<void> {
    session.activeWorkers = (session.activeWorkers ?? 0) + 1;
    session.workerExitPending = false;
    if (session.record.status === "idle" || session.record.status === "error") {
      await this.deps.setStatus(session, "working");
    }
    const signal = session.abort.signal;
    const parkGeneration = session.parkGeneration ?? 0;
    proc.onExit((code) => {
      if (signal.aborted) return;
      session.activeWorkers = Math.max(0, (session.activeWorkers ?? 1) - 1);
      if ((session.activeWorkers ?? 0) === 0) session.workerExitPending = true;
      if (parkGeneration !== (session.parkGeneration ?? 0)) return;
      if (code !== 0) {
        this.scheduleInterruption(session, signal);
        return;
      }
      setTimeout(() => {
        if (signal.aborted || this.deps.shuttingDown() || (session.activeWorkers ?? 0) > 0 || session.record.status !== "working") return;
        if ([...session.activities.values()].some((work) => work.source !== "external")) {
          void this.deps.interruption.interrupt(session, "worker_exit");
          return;
        }
        void this.adapterTurn(session, "idle")
          .catch((err) => this.deps.logger.warn("turn end not recorded", { sessionId: session.record.id, err: String(err) }));
      }, TURN_END_SETTLE_MS).unref();
    });
  }

  trackPersistentWorker(session: LiveSession, proc: WorkerProcess, signal: AbortSignal): void {
    // Bis zur Bewertung kann der Agent ersetzt sein (Denkstufe, sim/P0081): dann betrifft sein Ende den laufenden Zug nicht.
    session.currentAgent = proc;
    proc.onExit(() => this.deps.getSteerUC().scheduleInterruption(session, signal, () => session.currentAgent === proc));
  }

  scheduleInterruption(session: LiveSession, signal: AbortSignal): void {
    this.deps.getSteerUC().scheduleInterruption(session, signal);
  }
}
