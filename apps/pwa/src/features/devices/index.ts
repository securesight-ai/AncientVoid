import type { DevicesClient, DevicesShell } from "./application/ports.ts";
import { resetDevices, wireDevices } from "./application/frame.ts";
import { DeviceLayer, DevicePanel } from "./presentation/DeviceLayer.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DevicesFeatureDeps {
  api: DevicesClient;
  shell: DevicesShell;
}

export interface DevicesFeature {
  DeviceLayer: typeof DeviceLayer;
  DevicePanel: typeof DevicePanel;
}

export function createDevicesFeature(deps: DevicesFeatureDeps): DevicesFeature {
  resetDevices();
  wireDevices({ api: deps.api, shell: deps.shell });
  return { DeviceLayer, DevicePanel };
}
