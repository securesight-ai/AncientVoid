import { hostname } from "node:os";
import type { FastifyInstance } from "fastify";
import type { FleetApi, FleetHttpJson, FleetTokens } from "./application/ports.ts";
import { registerFleetRoutes } from "./presentation/fleet.routes.ts";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FleetDeps {
  api: FleetApi;
  httpJson: FleetHttpJson;
}

interface FleetRouteOptions {
  tokens: FleetTokens;
  hostId: string;
  hubVersion: string;
  hostLabel?: string;
}

export interface FleetFeature {
  api: FleetApi;
  registerRoutes(app: FastifyInstance, opts: FleetRouteOptions): void;
}

export function createFleetFeature(deps: FleetDeps): FleetFeature {
  return {
    api: deps.api,
    registerRoutes(app, opts) {
      registerFleetRoutes(app, { fleet: deps.api, httpJson: deps.httpJson, ...opts, hostLabel: opts.hostLabel ?? hostname() });
    },
  };
}

export type { FleetApi } from "./application/ports.ts";
