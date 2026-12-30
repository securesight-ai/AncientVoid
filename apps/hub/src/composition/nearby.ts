/** Composition-Bindung für nearby (ADR-0193): Netz, Uhr, Protokoll und die Route samt Befehl für den Agenten. */
import type { FastifyInstance } from "fastify";
import { createNearbyFeature, registerNearbyRoutes, type Nearby } from "../features/nearby/index.ts";
import { hubctlCommand } from "./access.ts";

export function wireNearby(logger: { warn(message: string, fields?: Record<string, unknown>): void }): Nearby {
  return createNearbyFeature({ fetch: (input, init) => fetch(input, init), now: () => new Date(), warn: (message, fields) => logger.warn(message, fields) });
}

export function wireNearbyRoutes(app: FastifyInstance, nearby: Nearby | undefined, sessions: { get(id: string): unknown }): void {
  registerNearbyRoutes(app, { nearby: nearby ?? null, sessionExists: (id) => Boolean(sessions.get(id)), command: hubctlCommand() });
}
