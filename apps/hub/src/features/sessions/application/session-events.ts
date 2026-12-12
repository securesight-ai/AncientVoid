/**
 * EPIC-P112 T112.46 — Gruppe E (Ereignisse/Frames); Benachrichtigungen in
 * `session-notifications.ts`. Host liefert emit/store bis die Bauordnung die
 * Emit-Deps vollständig injiziert (emitEvents bleibt vorerst in SessionRuntime).
 */
import type {
  EmittedEvent,
  EmittedStreamFrame,
  HubMetrics,
  HubNotification,
  HubLogger,
  NormalizedEvent,
  NotificationAction,
  WsStreamFrames,
} from "@ancientvoid/contracts";
import { EmittedStreamFrame as StreamFrameSchema } from "@ancientvoid/contracts";
import type { NotificationDraft } from "@ancientvoid/contracts";
import type { LiveSession } from "../domain/session-state.ts";

export interface SessionEventsHost {
  openStopped(sessionId: string): LiveSession | undefined;
  liveGet(sessionId: string): LiveSession | undefined;
  sessionExists(sessionId: string): boolean;
  emitEvents(session: LiveSession, events: EmittedEvent[]): Promise<void>;
  storeNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null): HubNotification;
  logger: HubLogger;
  metrics: HubMetrics | undefined;
  frameSubscribers: Map<string, Set<(frames: WsStreamFrames) => void>>;
  notificationListeners: Array<(n: HubNotification) => unknown>;
}

export class SessionEvents {
  private readonly host: SessionEventsHost;

  constructor(host: SessionEventsHost) {
    this.host = host;
  }

  subscribe(sessionId: string, cb: (events: NormalizedEvent[]) => void): () => void {
    const s = this.host.openStopped(sessionId);
    if (!s) return () => undefined;
    s.subscribers.add(cb);
    return () => s.subscribers.delete(cb);
  }

  subscribeFrames(sessionId: string, cb: (frames: WsStreamFrames) => void): () => void {
    let set = this.host.frameSubscribers.get(sessionId);
    if (!set) {
      set = new Set();
      this.host.frameSubscribers.set(sessionId, set);
    }
    const born = set;
    born.add(cb);
    return () => {
      born.delete(cb);
      if (born.size === 0) this.host.frameSubscribers.delete(sessionId);
    };
  }

  publishFrame(session: LiveSession, frame: EmittedStreamFrame): void {
    const parsed = StreamFrameSchema.safeParse(frame);
    if (!parsed.success) {
      this.host.logger.warn("live-frame abgelehnt", {
        sessionId: session.record.id,
        reason: parsed.error.issues[0]?.message ?? "Schema",
      });
      this.host.metrics?.inc("live_frames_rejected");
      return;
    }
    const set = this.host.frameSubscribers.get(session.record.id);
    if (!set || set.size === 0) return;
    const msg: WsStreamFrames = { type: "stream", sessionId: session.record.id, frames: [parsed.data] };
    for (const cb of set) {
      try {
        cb(msg);
      } catch {
        this.host.metrics?.inc("live_frames_dropped");
      }
    }
    this.host.metrics?.inc("live_frames");
  }

  async recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<boolean> {
    const live = this.host.liveGet(sessionId);
    if (!live) return false;
    await this.host.emitEvents(live, events);
    return true;
  }

  onNotification(listener: (n: HubNotification) => unknown): void {
    this.host.notificationListeners.push(listener);
  }

  pushNotification(sessionId: string, draft: NotificationDraft, action?: NotificationAction | null): HubNotification | null {
    return this.host.sessionExists(sessionId) ? this.host.storeNotification(sessionId, draft, action) : null;
  }

  pushHubNotification(draft: NotificationDraft): HubNotification {
    return this.host.storeNotification("", draft);
  }
}
