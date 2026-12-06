/** EPIC-P106 T106.45: öffentliche Tür des Desktop-Features — nur für Hub-Komposition und Routen. */
import { DesktopService } from "./application/desktop.service.ts";
import type { DesktopFacade, DesktopOptions } from "./application/api.ts";
import type { DesktopDb } from "./application/ports.ts";

export type { DesktopFacade, DesktopOptions } from "./application/api.ts";

/** Genau ein Pflicht-Parameter (D4): der Datenzugriff kommt von der Composition. */
export interface DesktopPorts {
  db: DesktopDb;
}

export function createDesktopFeature(ports: DesktopPorts, options: DesktopOptions = {}): DesktopFacade {
  return new DesktopService(ports.db, options);
}
