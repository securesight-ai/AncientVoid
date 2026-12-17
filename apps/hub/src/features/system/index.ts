/**
 * EPIC-P112 T112.36 — öffentliche Tür von system (D4).
 * Health/Deployment ohne presentation-I/O.
 */
import type { SystemIo } from "./application/ports.ts";
import { createNodeSystemIo } from "./infrastructure/node-io.ts";
import { deploymentIdentity } from "./presentation/deployment.ts";
import { registerSystemRoutes } from "./presentation/system.routes.ts";

export function defaultSystemIo(): SystemIo {
  return createNodeSystemIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface SystemFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeSystemIo()`. */
  io: SystemIo;
}

/** D4: genau ein Parameter. */
export function createSystemFeature(deps: SystemFeatureDeps): { io: SystemIo } {
  return { io: deps.io };
}

export type { SystemIo } from "./application/ports.ts";
export type { SystemRouteDeps } from "./presentation/system.routes.ts";
export { deploymentIdentity, registerSystemRoutes };
