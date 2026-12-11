/**
 * EPIC-P106 T106.35 — Android-Testgeräte als Feature (ADR-0067, ADR-0146): D4, genau ein Parameter.
 * Den Emulator-Dienst bindet die Composition; ohne ihn antworten die Routen 501.
 */
import type { FastifyInstance } from "fastify";
import type { DevicesRouteDeps } from "./presentation/device.routes.ts";
import type { DevicesApi } from "./application/api.ts";
import { registerDeviceRoutes } from "./presentation/device.routes.ts";

export interface DevicesDeps {
  service: DevicesApi | null;
}

export interface DevicesFeature {
  registerRoutes(app: FastifyInstance, ctx: DevicesRouteDeps): void;
}

export function createDevicesFeature(deps: DevicesDeps): DevicesFeature {
  return {
    registerRoutes(app, ctx) {
      registerDeviceRoutes(app, ctx, deps.service);
    },
  };
}
