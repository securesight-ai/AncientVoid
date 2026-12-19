import type { DevicesClient, DevicesShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { DevicesFrame } from "./application/frame.ts";
import { DevicesFrameContext } from "./application/frame-context.ts";
import { DeviceLayer, DevicePanel } from "./presentation/DeviceLayer.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DevicesFeatureDeps {
  api: DevicesClient;
  shell: DevicesShell;
}

export interface DevicesFeature {
  DeviceLayer: typeof DeviceLayer;
  DevicePanel: typeof DevicePanel;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: DevicesFrame;
}

export function createDevicesFeature(deps: DevicesFeatureDeps): DevicesFeature {
  const frame: DevicesFrame = { api: deps.api, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(DevicesFrameContext.Provider, { value: frame }, children) as VNode;
  return { DeviceLayer, DevicePanel, Provider, frame };
}
