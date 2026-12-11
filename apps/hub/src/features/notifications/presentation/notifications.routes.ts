import type { FastifyInstance } from "fastify";
import type { HubNotification } from "@ancientvoid/contracts";

/** Sessions-Fläche, wie die Notification-Routen sie brauchen (T106.67, features-isoliert). */
export interface NotificationsSessionsPort {
  notifications(afterId?: number, limit?: number): { items: HubNotification[]; lastId: number };
}

/** Ports der Notification-Routen. */
export interface NotificationsRouteDeps {
  sessions: NotificationsSessionsPort;
}

/** Cross-session notifications (ADR-0015). */
export function registerNotificationsRoutes(app: FastifyInstance, { sessions }: NotificationsRouteDeps): void {
  // ADR-0015: cross-session notifications; `after` for polling.
  app.get("/api/notifications", async (req) => {
    const q = req.query as { after?: string; limit?: string };
    const after = Number(q.after ?? 0);
    const limit = Number(q.limit ?? 50);
    return sessions.notifications(Number.isFinite(after) ? after : 0, Number.isFinite(limit) ? limit : 50);
  });
}
