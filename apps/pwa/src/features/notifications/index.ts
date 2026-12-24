import type { NotificationSoundPort, NotificationsApiPort, NotificationsHubPort, NotificationsShell, ReadMarksPort } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { NotificationsFrame } from "./application/frame.ts";
import { NotificationsFrameContext } from "./application/frame-context.ts";
import { NotificationCenter } from "./presentation/NotificationCenter.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NotificationsFeatureDeps {
  api: NotificationsApiPort;
  hub: NotificationsHubPort;
  marks: ReadMarksPort;
  sound: NotificationSoundPort;
  shell: NotificationsShell;
}

export interface NotificationsFeature {
  NotificationCenter: typeof NotificationCenter;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: NotificationsFrame;
}

export function createNotificationsFeature(deps: NotificationsFeatureDeps): NotificationsFeature {
  const frame: NotificationsFrame = { api: deps.api, hub: deps.hub, marks: deps.marks, sound: deps.sound, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(NotificationsFrameContext.Provider, { value: frame }, children) as VNode;
  return { NotificationCenter, Provider, frame };
}
