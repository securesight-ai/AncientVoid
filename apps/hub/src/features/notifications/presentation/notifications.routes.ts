import type { FastifyInstance } from "fastify";
import type { HubNotification } from "@ancientvoid/contracts";

/** Ports der Notification-Routen (T106.67, features-isoliert). */
export interface NotificationsRouteDeps {
  sessions: {
    notifications(afterId?: number, limit?: number): { items: HubNotification[]; lastId: number };
  };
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
