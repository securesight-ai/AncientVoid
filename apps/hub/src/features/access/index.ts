/**
 * EPIC-P106 T106.48 — features/access (ADR-0146): Zugangsdatei, Geheimnis-Halt,
 * Hinweise an Sitzungen und die Überwachung der Zugänge auf diesem Rechner.
 * Gebunden wird nur in composition/access.ts.
 */
import type { FastifyInstance } from "fastify";
import type { AccessInventorySource, AccessStateSource } from "./application/ports.ts";
import { registerAccessRoutes } from "./presentation/access.routes.ts";

/** `null`: the file or the watch is not set up; its routes answer 501. */
export interface AccessFeatureDeps {
  file: AccessStateSource | null;
  watch: AccessInventorySource | null;
}

export interface AccessFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createAccessFeature(deps: AccessFeatureDeps): AccessFeature {
  return { registerRoutes: (app) => registerAccessRoutes(app, deps) };
}

export type { AccessInventorySource, AccessNotify, AccessStateSource, AccessWatchDb } from "./application/ports.ts";
