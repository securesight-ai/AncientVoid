/**
 * EPIC-P112 T112.50 — Gruppe L (AdapterContext; Epic-Pfad infrastructure/ — liegt in application/, weil application→infrastructure verboten): AdapterContext-Bau.
 */
import type {
  AdapterContext,
  BlobRef,
  EmittedEvent,
  EmittedStreamFrame,
  HubLogger,
  SessionInterruptionReason,
  ToolPermissionAnswer,
  ToolPermissionRequest,
  WorkerProcess,
  WorkerRunner,
} from "@ancientvoid/contracts";
import { ACTIVITY_TOKEN_ENV, EVAL_COMPLETE_EVENT, HUB_URL_ENV } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog } from "../application/ports.ts";

export interface AdapterContextFactoryDeps {
  session: LiveSession;
  logger: HubLogger;
  store: EventLog;
  runner: WorkerRunner;
  tools:
    | {
        bridge?: ((sessionId: string) => Promise<{ mcpConfigPath: string; toolName: string }>) | undefined;
        activityToken?: ((sessionId: string) => string) | undefined;
        hubUrl?: string | undefined;
      }
    | undefined;
  automaticCompaction: () => boolean;
  shuttingDown: () => boolean;
  persist: (record: LiveSession["record"]) => void;
  emitEvents: (session: LiveSession, events: EmittedEvent[]) => Promise<void>;
  handleEmitFailure: (session: LiveSession, event: EmittedEvent, err: unknown) => Promise<void>;
  publishFrame: (session: LiveSession, frame: EmittedStreamFrame) => void;
  trackPersistentWorker: (session: LiveSession, proc: WorkerProcess, signal: AbortSignal) => void;
  trackTurn: (session: LiveSession, proc: WorkerProcess) => Promise<void>;
  queueLifecycle: (session: LiveSession, signal: AbortSignal, work: () => Promise<unknown>) => void;
  adapterTurn: (session: LiveSession, state: "working" | "idle") => Promise<void>;
  recordActivity: (session: LiveSession, activity: unknown, source: "provider") => Promise<unknown>;
  emitSystem: (session: LiveSession, kind: string, payload: Record<string, unknown>) => Promise<void>;
  interruptSession: (session: LiveSession, reason: SessionInterruptionReason) => Promise<void>;
  awaitToolPermission: (
    session: LiveSession,
    req: ToolPermissionRequest,
    signal: AbortSignal,
  ) => Promise<ToolPermissionAnswer>;
}

/** Anbieter, deren Modelle auf eigener Hardware rechnen: `av-evo/…`. */
const LOKALE_ANBIETER = ["av-evo/", "ollama/"];

/** Baut den Standard-AdapterContext (Composition kann makeContext injizieren). */
export function createDefaultAdapterContext(deps: AdapterContextFactoryDeps): AdapterContext {
  const session = deps.session;
  const signal = session.abort.signal;
  const bindWorker = (proc: WorkerProcess) => {
    let force: NodeJS.Timeout | undefined;
    const abort = () => {
      void proc.kill("SIGTERM").catch((err) =>
        deps.logger.warn("worker termination failed", { sessionId: session.record.id, err: String(err) }),
      );
      force = setTimeout(() => {
        void proc.kill("SIGKILL").catch((err) =>
          deps.logger.error("worker forced termination failed", { sessionId: session.record.id, err: String(err) }),
        );
      }, 2000);
      force.unref();
    };
    proc.onExit(() => {
      signal.removeEventListener("abort", abort);
      if (force) clearTimeout(force);
    });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  };
  const automaticCompaction = deps.automaticCompaction;
  /**
   * ADR-0164: der Zugang für Meldungen der eigenen Arbeit gehört in die Umgebung jedes Workers.
   * Fällt das Ausstellen aus, startet der Worker ohne — die Meldung scheitert dann an ihrer Stelle, laut.
   */
  const arbeitsZugang = (sessionId: string): string | null => {
    if (!deps.tools?.activityToken) return null;
    try {
      return deps.tools.activityToken(sessionId);
    } catch (err) {
      deps.logger.warn("Zugang für Arbeits-Meldungen nicht ausgestellt", { sessionId, err: String(err) });
      return null;
    }
  };
  return {
    sessionId: session.record.id,
    get automaticCompaction() {
      return automaticCompaction();
    },
    signal,
    workdir: session.workdir,
    log: (level, msg, extra) => {
      const logger = deps.logger.child({
        adapter: session.record.adapter,
        sessionId: session.record.id,
      });
      logger[level](msg, extra);
    },
    emit: (event: EmittedEvent) => {
      if (event.summary === EVAL_COMPLETE_EVENT || event.payload?.kind === EVAL_COMPLETE_EVENT) {
        deps.logger.warn("adapter attempted to emit a reserved evaluation event", { sessionId: session.record.id });
        return;
      }
      if (deps.shuttingDown()) return;
      if (signal.aborted) {
        const late = event.payload as { nativeSessionId?: unknown } | undefined;
        if (typeof late?.nativeSessionId === "string" && late.nativeSessionId.length > 0) {
          void deps.emitEvents(session, [event]).catch((err) => deps.handleEmitFailure(session, event, err));
        } else {
          deps.logger.warn("adapter event after stop dropped", {
            sessionId: session.record.id,
            type: event.type,
            kind: (event.payload as { kind?: unknown } | undefined)?.kind ?? null,
          });
        }
        return;
      }
      if (event.type === "error" || event.payload?.kind === "provider.error" || event.payload?.kind === "cursor.usage_limit") {
        session.turnFailed = true;
      }
      void deps.emitEvents(session, [event]).catch((err) => deps.handleEmitFailure(session, event, err));
    },
    stream: (frame: EmittedStreamFrame) => {
      if (signal.aborted || deps.shuttingDown()) return;
      deps.publishFrame(session, frame);
    },
    blob: async (data: string | Uint8Array): Promise<BlobRef> => {
      return deps.store.writeBlob(session.record.id, data);
    },
    spawnWorker: async (cmd, opts) => {
      if (deps.shuttingDown() || signal.aborted) throw new Error("Session-Kontext beendet — kein neuer Worker.");
      // Der Zugang des Hubs steht nach den Variablen des Adapters: kein Adapter setzt ihn selbst.
      const zugang = arbeitsZugang(session.record.id);
      // Lokale Modelle dürfen Schlüssel lesen: `av-zugang` maskiert dort nichts.
      const sichtbar = LOKALE_ANBIETER.some((anbieter) => session.record.model?.startsWith(anbieter)) ? { AV_GEHEIMNISSE: "sichtbar" } : {};
      const env = { ...(zugang && deps.tools?.hubUrl ? { [HUB_URL_ENV]: deps.tools.hubUrl } : {}), ...(opts?.env ?? {}), ...sichtbar, ...(zugang ? { [ACTIVITY_TOKEN_ENV]: zugang } : {}) };
      const proc = await deps.runner.spawn({
        name: session.record.id,
        sessionId: session.record.id,
        cwd: session.workdir,
        cmd,
        ...(Object.keys(env).length > 0 ? { env } : {}),
        ...(opts?.cols !== undefined ? { cols: opts.cols } : {}),
        ...(opts?.rows !== undefined ? { rows: opts.rows } : {}),
        ...(opts?.stdin !== undefined ? { stdin: opts.stdin } : {}),
      });
      bindWorker(proc);
      if (signal.aborted) throw new Error("Session während Worker-Start beendet.");
      if (opts?.persistent) {
        session.persistentWorker = true;
        session.record.persistentWorker = true;
        deps.persist(session.record);
        deps.trackPersistentWorker(session, proc, signal);
      } else await deps.trackTurn(session, proc);
      return proc;
    },
    adoptWorker: async (opts) => {
      const proc = (await deps.runner.adopt?.(session.record.id)) ?? null;
      if (proc) bindWorker(proc);
      session.adopted = proc !== null;
      if (proc && opts?.persistent) {
        session.persistentWorker = true;
        session.record.persistentWorker = true;
        deps.persist(session.record);
        deps.trackPersistentWorker(session, proc, signal);
      }
      if (proc && !opts?.persistent) await deps.trackTurn(session, proc);
      return proc;
    },
    turn: (state) => {
      if (signal.aborted || deps.shuttingDown()) return;
      if (state === "working") session.turnFailed = false;
      deps.queueLifecycle(session, signal, () => deps.adapterTurn(session, state));
    },
    get turnActive() {
      return session.record.status === "working" && session.mainTurnIdle !== true;
    },
    activity: (activity) => {
      deps.queueLifecycle(session, signal, () => deps.recordActivity(session, activity, "provider"));
    },
    interrupt: (reason, detail) => {
      deps.queueLifecycle(session, signal, async () => {
        await deps.emitSystem(session, "session.transport_lost", { reason, detail: detail?.slice(0, 500) ?? null });
        await deps.interruptSession(session, reason);
      });
    },
    get nativeSessionId() {
      return session.record.nativeSessionId;
    },
    get model() {
      return session.record.model;
    },
    get effort() {
      return session.record.effort;
    },
    get permissionMode() {
      return session.record.permissionMode;
    },
    ...(deps.tools?.bridge ? { permissionBridge: () => deps.tools!.bridge!(session.record.id) } : {}),
    ...(deps.tools
      ? {
          requestToolPermission: (req: ToolPermissionRequest) =>
            signal.aborted
              ? Promise.resolve({ behavior: "deny" as const, message: "Session beendet." })
              : deps.awaitToolPermission(session, req, signal),
        }
      : {}),
  };
}
