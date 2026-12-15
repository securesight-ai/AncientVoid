/**
 * EPIC-P106 T106.48 — features/access (ADR-0146): Zugangsdatei, Geheimnis-Halt,
 * Hinweise an Sitzungen und die Überwachung der Zugänge auf diesem Rechner.
 * Gebunden wird nur in composition/access.ts.
 * EPIC-P112 T112.40: AccessIo-Defaults (node:os hinter Ports).
 * EPIC-P112 T112.58: Deps-Felder in der Fabrik gelesen (N10/D4b).
 */
import type { FastifyInstance } from "fastify";
import { setAccessIoDefaults } from "./application/io-defaults.ts";
import type { AccessInventorySource, AccessIo, AccessStateSource } from "./application/ports.ts";
import { createNodeAccessIo } from "./infrastructure/node-io.ts";
import { registerAccessRoutes } from "./presentation/access.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultAccessIo(): AccessIo {
  return createNodeAccessIo();
}

setAccessIoDefaults(defaultAccessIo());

/** `null`: the file or the watch is not set up; its routes answer 501. */
export interface AccessFeatureDeps {
  file: AccessStateSource | null;
  watch: AccessInventorySource | null;
}

export interface AccessFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createAccessFeature(deps: AccessFeatureDeps): AccessFeature {
  const file = deps.file;
  const watch = deps.watch;
  return { registerRoutes: (app) => registerAccessRoutes(app, { file, watch }) };
}

export type { AccessInventorySource, AccessIo, AccessNotify, AccessStateSource, AccessWatchDb } from "./application/ports.ts";

/** EPIC-P112 T112.115: hubctl secrets nutzt Parser und Pfad über die Feature-Tür. */
export { parseSecrets } from "./domain/secrets-file.ts";
export { secretsFilePath } from "./application/secrets-path.ts";
