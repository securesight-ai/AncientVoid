/**
 * EPIC-P106 T106.35 — Composition-Bindung für die Android-Testgeräte (ADR-0067, ADR-0146): baut den
 * Emulator-Dienst (vorher in legacy.ts). AV-eigene Emulatoren laufen mit Ownership-Marker und überleben einen
 * Hub-Neustart (Adoption nur mit belegtem Eigentum); ohne SDK/KVM meldet der Dienst ehrlich „nicht verfügbar“.
 */
import type { HubConfig } from "@ancientvoid/core";
import { createDevicesFeature, type DevicesFeature } from "../features/devices/index.ts";
import { DeviceService } from "../features/devices/infrastructure/device-service.ts";

interface SessionView {
  get(id: string): { archived?: boolean; status: string } | undefined;
}

export function wireDeviceService(config: HubConfig, dataDir: string, sessions: SessionView): DeviceService {
  const { devices } = config;
  return new DeviceService({
    dataDir,
    ...(devices.sdkRoot ? { sdkRoot: devices.sdkRoot } : {}),
    ...(devices.avdHome ? { avdHome: devices.avdHome } : {}),
    ...(devices.kvmPath ? { kvmPath: devices.kvmPath } : {}),
    avdAllowlist: devices.avdAllowlist,
    maxEmulators: devices.maxEmulators,
    ...(devices.setup.jdkUrl || devices.setup.toolsUrl || devices.setup.packages
      ? { setup: { ...(devices.setup.jdkUrl ? { jdkUrl: devices.setup.jdkUrl } : {}), ...(devices.setup.toolsUrl ? { toolsUrl: devices.setup.toolsUrl } : {}), ...(devices.setup.packages ? { packages: devices.setup.packages } : {}) } }
      : {}),
    isActive: (id) => {
      const rec = sessions.get(id);
      return Boolean(rec) && !rec!.archived && !["stopped", "error"].includes(rec!.status);
    },
  });
}

/** Composition Root: Feature mit Dienst oder ohne (dann 501). */
export function wireDevices(input: { service: DeviceService | undefined }): DevicesFeature {
  return createDevicesFeature({ service: input.service ?? null });
}

/** Für HubAppDeps: app.ts holt Feature-Typen nur über die Composition (D3). */
export type { DeviceService };
