/**
 * Besitz der notifications-Instanz (EPIC-P106 T106.56, Regel B1): eine Fläche, eine Instanz.
 * Die Verfahren sind zustandslos, aber die Uhr der Fläche wird genau hier gesetzt — und zwar
 * einmal, damit `sessions`, `push` und die Sync-Meldungen dieselbe Instanz sehen.
 */
import { createNotificationsFeature, type NotificationsPorts, type NotificationsSurface } from "../features/notifications/index.ts";

const surface = createNotificationsFeature({ now: () => new Date() });

export function wireNotifications(ports?: NotificationsPorts): NotificationsSurface {
  return ports ? createNotificationsFeature(ports) : surface;
}
