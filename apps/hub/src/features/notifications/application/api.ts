/**
 * Öffentliche API der notifications-Fläche (EPIC-P106 T106.56, Regel D2): Verbraucher außerhalb
 * von composition/ und main.ts importieren von hier — nie aus `index.ts`, nie aus `infrastructure/`.
 * Die Instanz der Fläche kommt aus `composition/notifications.ts` (B1).
 */
export {
  notificationFor,
  notificationHorizonCutoff,
  parseNotificationAction,
  parseNotificationParams,
  projectName,
} from "./notification-rules.ts";
export { renderServerMessage } from "./i18n/index.ts";
