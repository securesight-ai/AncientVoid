/**
 * Die Fläche als ein Objekt (EPIC-P106 T106.56, Regel B1 + D4): `sessions`, `push` und die
 * Sync-Meldungen brauchen dieselben Verfahren — deshalb eine Instanz, die `composition/` besitzt,
 * statt beliebig vieler Funktionsimporte. Die Uhr ist gesetzt (`now`), weil der Anzeigehorizont
 * sonst die Wanduhr liest.
 */
import {
  notificationFor,
  notificationHorizonCutoff,
  parseNotificationAction,
  parseNotificationParams,
  projectName,
} from "./notification-rules.ts";
import { renderServerMessage } from "./i18n/index.ts";

export interface NotificationsSurface {
  notificationFor: typeof notificationFor;
  projectName: typeof projectName;
  parseNotificationAction: typeof parseNotificationAction;
  parseNotificationParams: typeof parseNotificationParams;
  notificationHorizonCutoff(now?: Date): string;
  renderServerMessage: typeof renderServerMessage;
}

export function buildNotifications(ports: { now: () => Date }): NotificationsSurface {
  return {
    notificationFor,
    projectName,
    parseNotificationAction,
    parseNotificationParams,
    notificationHorizonCutoff: (now?: Date) => notificationHorizonCutoff(now ?? ports.now()),
    renderServerMessage,
  };
}

