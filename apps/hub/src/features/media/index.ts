/**
 * EPIC-P112 T112.25 — öffentliche Tür von media (D4).
 * MediaIo-Defaults (node:* hinter Ports).
 */
import { setMediaIoDefaults } from "./application/io-defaults.ts";
import { MediaJobs, type MediaJobsOptions } from "./application/jobs.ts";
import type { MediaDb, MediaIo } from "./application/ports.ts";
import { createNodeMediaIo } from "./infrastructure/node-io.ts";
import { registerMediaRoutes } from "./presentation/media.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Klassen ohne explizite Ports gebaut werden. */
export function defaultMediaIo(): MediaIo {
  return createNodeMediaIo();
}

setMediaIoDefaults(defaultMediaIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface MediaFeatureDeps {
  db: MediaDb;
  options: MediaJobsOptions;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeMediaIo()`. */
  io: MediaIo;
}

/** D4: genau ein Parameter. */
export function createMediaFeature(deps: MediaFeatureDeps): MediaJobs {
  setMediaIoDefaults(deps.io);
  return new MediaJobs(deps.db, { ...deps.options, io: deps.io });
}

export type { MediaDb, MediaIo, MediaSettings } from "./application/ports.ts";
export type { MediaJobsOptions } from "./application/jobs.ts";
export { MediaJobs, cleanOcr } from "./application/jobs.ts";
export { checkMediaUrl, runTool, type ToolRunner } from "./application/tools.ts";
export { registerMediaRoutes };
