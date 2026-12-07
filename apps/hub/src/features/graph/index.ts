/** EPIC-P106 T106.75: öffentliche Tür des graph-Features — nur für Hub-Komposition und Routen. */
import type { GraphApi } from "./application/api.ts";
import type { ProjectPathGuard } from "./application/ports.ts";

export type { GraphApi } from "./application/api.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface GraphPorts {
  isPathAllowed: ProjectPathGuard;
}

export function createGraphFeature(ports: GraphPorts): GraphApi {
  return { isPathAllowed: ports.isPathAllowed };
}
