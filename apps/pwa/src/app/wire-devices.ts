/**
 * P112 T112.86 — Geräte-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createDevicesFeature } from "../features/devices/index.ts";
import { createDevicesHttpClient } from "../features/devices/infrastructure/api.ts";
import type { DeviceSessionInfo, PopoutResult, PopoutTarget } from "../features/devices/application/ports.ts";
import { onLayerOpen } from "../features/session/session-deps.ts";
import { remoteHost } from "../shared/session/host.ts";

const http = createDevicesHttpClient();

/** Einmal aus wirePwaFrame. */
export function wireDevicesFeature(opts: {
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  getHubStatus: () => { sessions: readonly DeviceSessionInfo[] };
}): ReturnType<typeof createDevicesFeature> {
  return createDevicesFeature({
    api: http,
    shell: {
      openPopout: opts.openPopout,
      getHubStatus: opts.getHubStatus,
      onLayerOpen: (cb) => onLayerOpen("devices", cb),
      remoteHost,
    },
  });
}
