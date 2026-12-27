/** P112 T112.126 — Frame des Moduls notifications: injizierte Ports. Die Instanz entsteht in `createNotificationsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { NotificationSoundPort, NotificationsApiPort, NotificationsHubPort, NotificationsShell, ReadMarksPort } from "./ports.ts";
export type NotificationsFrame = {
  api: NotificationsApiPort;
  hub: NotificationsHubPort;
  marks: ReadMarksPort;
  sound: NotificationSoundPort;
  shell: NotificationsShell;
};
