/**
 * EPIC-P112 T112.36 — öffentliche Tür von system (D4).
 * SystemIo-Defaults (node:* hinter Ports); Health/Deployment ohne presentation-I/O.
 */
import { setSystemIoDefaults } from "./application/io-defaults.ts";
import type { SystemIo } from "./application/ports.ts";
import { createNodeSystemIo } from "./infrastructure/node-io.ts";
import { deploymentIdentity } from "./presentation/deployment.ts";
import { registerSystemRoutes } from "./presentation/system.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultSystemIo(): SystemIo {
  return createNodeSystemIo();
}

setSystemIoDefaults(defaultSystemIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface SystemFeatureDeps {
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeSystemIo()`. */
  io: SystemIo;
}

/** D4: genau ein Parameter — setzt IO-Defaults für Deployment/Health. */
export function createSystemFeature(deps: SystemFeatureDeps): { io: SystemIo } {
  setSystemIoDefaults(deps.io);
  return { io: deps.io };
}

export type { SystemIo } from "./application/ports.ts";
export type { SystemRouteDeps } from "./presentation/system.routes.ts";
export { deploymentIdentity, registerSystemRoutes };
