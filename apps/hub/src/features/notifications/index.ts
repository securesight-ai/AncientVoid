/** notifications-Fläche: Wann verdient ein Ereignis Aufmerksamkeit quer über die Sessions? */
import { buildNotifications, type NotificationsSurface } from "./application/surface.ts";

export type { NotificationsSurface } from "./application/surface.ts";

/** Genau ein Pflicht-Parameter (D4): die Uhr der Fläche — der Anzeigehorizont liest sonst die Wanduhr. */
export interface NotificationsPorts {
  now: () => Date;
}

export function createNotificationsFeature(ports: NotificationsPorts): NotificationsSurface {
  const now = ports.now;
  return buildNotifications({ now });
}
