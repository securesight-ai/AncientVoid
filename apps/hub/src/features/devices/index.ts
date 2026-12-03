/**
 * EPIC-P101 T101.27 — Feature devices (Presentation-Strangler; D4).
 */
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../../route-context.ts";
import { registerDeviceRoutes } from "./presentation/device.routes.ts";

export interface DevicesDeps {
  readonly featureName: "devices";
}

export interface DevicesFeature {
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createDevicesFeature(deps: DevicesDeps): DevicesFeature {
  void deps;
  return {
    registerRoutes(app, ctx) {
      registerDeviceRoutes(app, ctx as never);
    },
  };
}
