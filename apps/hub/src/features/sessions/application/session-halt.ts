/**
 * EPIC-P112 T112.52 — Gruppe H (Stop / Park / Shutdown), ohne extends.
 */
import type {
  Ack,
  HubLogger,
  HubMetrics,
  SessionRecord,
  AdapterContext,
  SessionStatus,
} from "@ancientvoid/contracts";
import type {
  ResumableAdapter,
  AdapterPort,
  EventLog,
} from "./ports.ts";
import type { SessionQueue } from "../domain/session-queue.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { SessionRecovery } from "./session-recovery.ts";
import type {
  CheckoutLeases,
  Workplace,
  WorkspaceDienste,
} from "./workspace-ports.ts";

export interface SessionHaltDeps {
  live: Map<string, LiveSession>;
  queue: SessionQueue;
  uncertainQueue: Set<string>;
  store: EventLog;
  registry: AdapterPort;
  worktrees: Workplace | undefined;
  workspaceServices: WorkspaceDienste;
  checkoutLeases: CheckoutLeases;
  recovery: SessionRecovery;
  metrics: HubMetrics | undefined;
  logger: HubLogger;
  setShuttingDown: (value: boolean) => void;
  heartbeatTimer: NodeJS.Timeout;
  makeContext: (session: LiveSession) => AdapterContext;
  setStatus: (session: LiveSession, status: SessionStatus) => Promise<void>;
  emitSystem: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  dispatchDigest: (session: LiveSession) => void;
  teardownWorkspaceOnce: (
    sessionId: string,
    actor?: string,
  ) => Promise<"none" | "ok" | "failed">;
}

export class SessionHalt {
  private readonly deps: SessionHaltDeps;
  constructor(deps: SessionHaltDeps) {
    this.deps = deps;
  }

  /**
   * BUG-0392: Der Anspruch (`stopping`) steht synchron — `setStatus` schreibt den Status vor
   * seinem ersten `await`, ein nachkommender Stop sieht ihn im selben Tick und tut nichts
   * (genau ein `session.stopped`). Bewusst nicht durch die Pro-Session-Kette: ein Stop muss
   * laufende Kettenarbeit (automatischer Start, Steer) abbrechen, nicht hinter ihr warten
   * (ADR-0074). Ein gleichzeitiges Löschen sieht `stopping` und bekommt 409.
   */
  async stop(sessionId: string, actor?: string): Promise<Ack> {
    return this.runStop(sessionId, actor);
  }

  /** Wie `stop`; die Aufrufer aus der Kette (Archivieren, Löschen, Steer „stop“) und der Shutdown nennen es so. */
  async stopNow(sessionId: string, actor?: string): Promise<Ack> {
    return this.runStop(sessionId, actor);
  }

  private async runStop(sessionId: string, actor: string | undefined): Promise<Ack> {
    const claimed = await this.claim(sessionId);
    if (claimed === "missing") return { ok: false, detail: "session not live" };
    if (claimed === "settled") return { ok: true };
    await this.teardown(claimed.session, actor);
    return { ok: true };
  }

  /** Synchroner Anspruch: `stopping`/`stopped` heißt, ein Stop läuft schon oder ist fertig. */
  private async claim(
    sessionId: string,
  ): Promise<"missing" | "settled" | { session: LiveSession }> {
    const session = this.deps.live.get(sessionId);
    if (!session) return "missing";
    if (session.heldForEngine) {
      // ADR-0199: Eine ruhende Session hat noch keinen Lauf, den ein Stopp beendet — zurückgenommen wird die wartende Frage.
      session.heldForEngine = false;
      for (const item of this.deps.queue.list(sessionId)) await this.deps.emitSystem(session, "session.unqueued", { queueId: item.id, actor: null });
      this.deps.queue.clear(sessionId);
    }
    if (session.record.status === "stopping" || session.record.status === "stopped")
      return "settled";
    session.record.parkReason = null;
    await this.deps.setStatus(session, "stopping");
    return { session };
  }

  private async teardown(session: LiveSession, actor?: string): Promise<void> {
    const sessionId = session.record.id;
    for (const item of this.deps.queue.list(sessionId))
      this.deps.uncertainQueue.delete(item.id);
    this.deps.queue.clear(sessionId);
    session.abort.abort();
    try {
      if (session.handle)
        await session.adapter.stop(
          session.handle,
          this.deps.makeContext(session),
        );
    } finally {
      await this.deps.workspaceServices
        .stopAll(sessionId, (kind, payload) =>
          this.deps.emitSystem(session, kind, payload),
        )
        .catch((err) =>
          this.deps.logger.warn("service stop failed", {
            sessionId,
            err: err instanceof Error ? err.message : String(err),
          }),
        );
      const teardown = await this.deps
        .teardownWorkspaceOnce(sessionId, actor)
        .catch(() => "failed" as const);
      if (session.worktreeIsolated && this.deps.worktrees) {
        try {
          if (teardown === "failed") {
            await this.deps.emitSystem(session, "session.worktree_kept", {
              path: this.deps.worktrees.pathFor(session.record.id),
              branch: this.deps.worktrees.branchFor(session.record.id),
              reason: "teardown",
            });
          } else if (
            await this.deps.worktrees.hasWork(
              session.record.id,
              session.record.worktreeSha,
              session.record.project,
            )
          ) {
            await this.deps.emitSystem(session, "session.worktree_kept", {
              path: this.deps.worktrees.pathFor(session.record.id),
              branch: this.deps.worktrees.branchFor(session.record.id),
            });
          } else {
            await this.deps.worktrees.remove(
              session.record.id,
              session.record.project,
            );
          }
        } catch (err) {
          await this.deps.emitSystem(
            session,
            "session.worktree_cleanup_failed",
            {
              error: err instanceof Error ? err.message : String(err),
            },
          );
        }
      }
      await this.deps.setStatus(session, "stopped");
      this.deps.checkoutLeases.release(sessionId);
      await this.deps.emitSystem(session, "session.stopped", {
        actor: actor ?? null,
      });
      this.deps.metrics?.inc("sessions_stopped");
      this.deps.logger.info("session stopped", {
        sessionId,
        adapter: session.record.adapter,
      });
      this.deps.dispatchDigest(session);
    }
  }

  async park(sessionId: string, actor?: string): Promise<Ack> {
    const session = this.deps.live.get(sessionId);
    if (!session) return { ok: false, detail: "session not live" };
    await this.parkFor(session, "manual", actor);
    return { ok: true };
  }

  /** T2.7/ADR-0008: the one place any kind of park actually happens. */
  async parkFor(
    session: LiveSession,
    reason: SessionRecord["parkReason"],
    actor?: string,
  ): Promise<void> {
    session.parkGeneration = (session.parkGeneration ?? 0) + 1;
    if (!session.handle) session.abort.abort();
    if (session.handle) {
      try {
        await session.adapter.steer(
          session.handle,
          { kind: "park" },
          this.deps.makeContext(session),
        );
      } catch (err) {
        await this.deps.emitSystem(session, "session.park_signal_failed", {
          reason,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    session.record.parkReason = reason;
    await this.deps.setStatus(session, "parked");
    await this.deps.emitSystem(session, "session.parked", {
      reason,
      actor: actor ?? null,
    });
  }

  async shutdown(options: { keepWorkers?: boolean } = {}): Promise<void> {
    this.deps.setShuttingDown(true);
    clearInterval(this.deps.heartbeatTimer);
    this.deps.recovery.close();
    if (options.keepWorkers) {
      await this.deps.store.flush();
      return;
    }
    for (const [id, session] of this.deps.live) {
      if (
        session.record.status === "stopped" ||
        session.record.status === "stopping"
      )
        continue;
      const adapter = this.deps.registry.get(session.record.adapter)
        ?.adapter as ResumableAdapter | undefined;
      if (await adapter?.resumesWhileIdle?.(id).catch(() => false)) {
        session.abort.abort();
        await adapter!.detach?.(id);
        continue;
      }
      await this.stopNow(id).catch(() => undefined);
    }
    await this.deps.store.flush();
  }
}
