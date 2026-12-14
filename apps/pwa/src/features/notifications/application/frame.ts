/** P112 T112.87 — injizierte Ports für notifications. */
import type { NotificationSoundPort, NotificationsApiPort, NotificationsShell, ReadMarksPort } from "./ports.ts";

export type NotificationsFrame = {
  api: NotificationsApiPort;
  marks: ReadMarksPort;
  sound: NotificationSoundPort;
  shell: NotificationsShell;
};

let wired: NotificationsFrame | null = null;

export function wireNotifications(frame: NotificationsFrame): void {
  if (wired) throw new Error("notifications already wired");
  wired = frame;
}

export function resetNotifications(): void {
  wired = null;
}

export function notificationsFrame(): NotificationsFrame {
  if (!wired) throw new Error("notifications not wired");
  return wired;
}
