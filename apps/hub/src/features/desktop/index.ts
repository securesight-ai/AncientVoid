/**
 * EPIC-P106 T106.45 / EPIC-P112 T112.43a: öffentliche Tür des Desktop-Features —
 * nur für Hub-Komposition und Routen.
 */
import { createSqliteDesktopActions } from "./infrastructure/sqlite-action-repository.ts";
import { DesktopService } from "./application/desktop.service.ts";
import type { DesktopFacade, DesktopOptions } from "./application/api.ts";
import type { DesktopDb, DesktopIo } from "./application/ports.ts";
import { createNodeDesktopIo } from "./infrastructure/node-io.ts";

export type { DesktopFacade } from "./application/api.ts";
export type { DesktopIo } from "./application/ports.ts";

export function defaultDesktopIo(): DesktopIo {
  return createNodeDesktopIo();
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface DesktopPorts {
  db: DesktopDb;
  options: DesktopOptions;
  /** Crypto-I/O — infrastructure liefert `createNodeDesktopIo()`. */
  io: DesktopIo;
}

export function createDesktopFeature(ports: DesktopPorts): DesktopFacade {
  return new DesktopService(createSqliteDesktopActions(ports.db), ports.options, ports.io);
}
