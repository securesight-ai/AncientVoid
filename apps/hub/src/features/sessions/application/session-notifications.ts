/**
 * EPIC-P112 T112.46 — Gruppe E (Benachrichtigungen), ohne extends.
 */
import type {
  HubLogger,
  HubNotification,
  NormalizedEvent,
  NotificationAction,
  NotificationDraft,
  ReportingSink,
  SessionRecord,
  SessionSummary,
} from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";
import type { EventLog, SessionCollaborators, SessionsDb } from "./ports.ts";
import type { SessionSignale } from "./session-laufzeit.ts";

export interface SessionNotificationsDeps {
  db: SessionsDb;
  collaborators: SessionCollaborators;
  logger: HubLogger;
  sessionExists: (sessionId: string) => boolean;
  signale: SessionSignale;
  store?: EventLog;
  reportingSinks?: ReportingSink[];
  sessionSummary?: ((record: SessionRecord, events: NormalizedEvent[]) => SessionSummary) | undefined;
  emitSystem?: (
    session: LiveSession,
    kind: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
}

export class SessionNotifications {
  private readonly deps: SessionNotificationsDeps;
  readonly listeners: Array<(n: HubNotification) => unknown> = [];
  private prunedAt = 0;

  constructor(deps: SessionNotificationsDeps) {
    this.deps = deps;
  }

  onNotification(listener: (n: HubNotification) => unknown): void {
    this.listeners.push(listener);
  }

  recordNotifications(session: LiveSession, events: readonly NormalizedEvent[]): void {
    const ctx = { adapter: session.record.adapter, project: session.record.project };
    const store = (draft: NotificationDraft, ts: string) => {
      const res = this.deps.db
        .prepare(
          "INSERT INTO notifications (session_id, level, title, detail, kind, created_at, message_key, params) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          session.record.id,
          draft.level,
          draft.title,
          draft.detail,
          draft.kind,
          ts,
          draft.messageKey ?? null,
          draft.params ? JSON.stringify(draft.params) : null,
        );
      const stored: HubNotification = {
        id: Number(res.lastInsertRowid),
        sessionId: session.record.id,
        level: draft.level,
        title: draft.title,
        detail: draft.detail,
        kind: draft.kind,
        createdAt: ts,
        ...(draft.messageKey ? { messageKey: draft.messageKey } : {}),
        ...(draft.params ? { params: draft.params } : {}),
      };
      for (const listener of this.listeners) {
        void Promise.resolve()
          .then(() => listener(stored))
          .catch((err) => this.deps.logger.warn("notification listener failed", { err: String(err) }));
      }
      this.deps.signale.emit("notification-stored", {
        sessionId: session.record.id,
        notificationId: stored.id,
      });
    };
    const notifyFailure = (generic: NotificationDraft | null, ts: string) => {
      if (session.runFailureNotified) return;
      store(
        session.pendingErrorDraft ??
          generic ?? {
            level: "error",
            title: `${this.deps.collaborators.notifications.projectName(ctx.project)} · ${ctx.adapter} fehlgeschlagen`,
            detail: null,
            kind: "session.turn_failed",
          },
        ts,
      );
      session.pendingErrorDraft = null;
      session.runFailureNotified = true;
    };
    for (const event of events) {
      const kind = (event.payload as { kind?: unknown }).kind;
      if (kind === "session.prompt") {
        session.pendingErrorDraft = null;
        session.runFailureNotified = false;
      }
      switch (kind) {
        case "provider.error": {
          session.pendingErrorDraft = this.deps.collaborators.notifications.notificationFor(event, ctx) ?? null;
          continue;
        }
        case "session.interrupted": {
          if (session.runFailureNotified) continue;
          notifyFailure(this.deps.collaborators.notifications.notificationFor(event, ctx), event.ts);
          continue;
        }
        case "adapter.down": {
          if (session.record.status === "interrupted" || session.runFailureNotified) continue;
          notifyFailure(this.deps.collaborators.notifications.notificationFor(event, ctx), event.ts);
          continue;
        }
        case "session.turn_end": {
          const reason = (event.payload as { reason?: unknown }).reason;
          if (reason === "error") notifyFailure(this.deps.collaborators.notifications.notificationFor(event, ctx), event.ts);
          else if (reason !== "interrupted") {
            const draft = this.deps.collaborators.notifications.notificationFor(event, ctx);
            if (draft) store(draft, event.ts);
            session.pendingErrorDraft = null;
            session.runFailureNotified = false;
          }
          continue;
        }
        default: {
          const draft = this.deps.collaborators.notifications.notificationFor(event, ctx);
          if (!draft) continue;
          if (draft.level === "error") notifyFailure(draft, event.ts);
          else store(draft, event.ts);
        }
      }
    }
  }

  notifications(afterId = 0, limit = 50): { items: HubNotification[]; lastId: number } {
    const horizon = this.deps.collaborators.notifications.notificationHorizonCutoff();
    if (Date.now() - this.prunedAt > 3600_000) {
      this.prunedAt = Date.now();
      this.deps.db.prepare("DELETE FROM notifications WHERE created_at < ?").run(horizon);
    }
    const rows = this.deps.db
      .prepare("SELECT * FROM notifications WHERE id > ? AND created_at >= ? ORDER BY id DESC LIMIT ?")
      .all(afterId, horizon, Math.min(Math.max(limit, 1), 200)) as unknown as {
      id: number;
      session_id: string;
      level: HubNotification["level"];
      title: string;
      detail: string | null;
      kind: string;
      created_at: string;
      action: string | null;
      message_key: string | null;
      params: string | null;
    }[];
    const last = this.deps.db.prepare("SELECT MAX(id) AS id FROM notifications").get() as { id: number | null };
    return {
      items: rows.map((row) => ({
        id: row.id,
        sessionId: row.session_id,
        level: row.level,
        title: row.title,
        detail: row.detail,
        kind: row.kind,
        createdAt: row.created_at,
        action: this.deps.collaborators.notifications.parseNotificationAction(row.action),
        ...(row.message_key ? { messageKey: row.message_key } : {}),
        ...(() => {
          const p = this.deps.collaborators.notifications.parseNotificationParams(row.params);
          return p ? { params: p } : {};
        })(),
      })),
      lastId: last.id ?? 0,
    };
  }

  pushNotification(
    sessionId: string,
    draft: NotificationDraft,
    action?: NotificationAction | null,
  ): HubNotification | null {
    return this.deps.sessionExists(sessionId) ? this.storeNotification(sessionId, draft, action) : null;
  }

  pushHubNotification(draft: NotificationDraft): HubNotification {
    return this.storeNotification("", draft);
  }

  storeNotification(
    sessionId: string,
    draft: NotificationDraft,
    action?: NotificationAction | null,
  ): HubNotification {
    const ts = new Date().toISOString();
    const res = this.deps.db
      .prepare(
        "INSERT INTO notifications (session_id, level, title, detail, kind, created_at, action, message_key, params) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        sessionId,
        draft.level,
        draft.title,
        draft.detail,
        draft.kind,
        ts,
        action ? JSON.stringify(action) : null,
        draft.messageKey ?? null,
        draft.params ? JSON.stringify(draft.params) : null,
      );
    const stored: HubNotification = {
      id: Number(res.lastInsertRowid),
      sessionId,
      level: draft.level,
      title: draft.title,
      detail: draft.detail,
      kind: draft.kind,
      createdAt: ts,
      ...(action ? { action } : {}),
      ...(draft.messageKey ? { messageKey: draft.messageKey } : {}),
      ...(draft.params ? { params: draft.params } : {}),
    };
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(stored))
        .catch((err) => this.deps.logger.warn("notification listener failed", { err: String(err) }));
    }
    this.deps.signale.emit("notification-stored", { sessionId, notificationId: stored.id });
    return stored;
  }

  /** ADR-0009: fire-and-forget, best-effort. A throwing/rejecting sink
   * must never affect the (already-returned) stop() result — errors are
   * caught per-sink and surfaced as a real system event instead of a
   * silent drop (AGENTS.md Regel 6 "fail loud"). */
  dispatchDigest(session: LiveSession): void {
    const sinks = this.deps.reportingSinks ?? [];
    const summarize = this.deps.sessionSummary;
    const store = this.deps.store;
    const emitSystem = this.deps.emitSystem;
    if (sinks.length === 0 || !summarize || !store || !emitSystem) return;
    // A resume may begin while the journal flushes; the digest belongs to this boundary.
    const record = { ...session.record };
    void (async () => {
      await store.flush(record.id);
      const events = (await store.replay(record.id)).filter((e) => e.seq <= record.lastSeq);
      const summary = summarize(record, events);
      for (const sink of sinks) {
        try {
          await sink(summary);
        } catch (err) {
          await emitSystem(session, "session.digest_sink_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    })();
  }
}
