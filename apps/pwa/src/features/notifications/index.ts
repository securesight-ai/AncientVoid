import type { NotificationSoundPort, NotificationsApiPort, NotificationsShell, ReadMarksPort } from "./application/ports.ts";
import { resetNotifications, wireNotifications } from "./application/frame.ts";
import { NotificationCenter } from "./presentation/NotificationCenter.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NotificationsFeatureDeps {
  api: NotificationsApiPort;
  marks: ReadMarksPort;
  sound: NotificationSoundPort;
  shell: NotificationsShell;
}

export interface NotificationsFeature {
  NotificationCenter: typeof NotificationCenter;
}

export function createNotificationsFeature(deps: NotificationsFeatureDeps): NotificationsFeature {
  resetNotifications();
  wireNotifications({ api: deps.api, marks: deps.marks, sound: deps.sound, shell: deps.shell });
  return { NotificationCenter };
}
