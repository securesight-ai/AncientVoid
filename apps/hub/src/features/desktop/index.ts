/** EPIC-P106 T106.45: öffentliche Tür des Desktop-Features — nur für Hub-Komposition und Routen. */
import { DesktopService } from "./application/desktop.service.ts";
import type { DesktopFacade, DesktopOptions } from "./application/api.ts";
import type { DesktopDb } from "./application/ports.ts";

export type { DesktopFacade, DesktopOptions } from "./application/api.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface DesktopPorts {
  db: DesktopDb;
  options: DesktopOptions;
}

export function createDesktopFeature(ports: DesktopPorts): DesktopFacade {
  return new DesktopService(ports.db, ports.options);
}
