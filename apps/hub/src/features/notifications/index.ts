/**
 * EPIC-P101 T101.27 — Feature notifications (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerNotificationsRoutes } from "./presentation/notifications.routes.ts";

export interface NotificationsDeps {
  readonly featureName: "notifications";
}

export interface NotificationsFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createNotificationsFeature(deps: NotificationsDeps): NotificationsFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerNotificationsRoutes(app, ctx as never);
    },
  };
}
