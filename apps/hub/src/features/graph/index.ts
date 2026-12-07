/** EPIC-P106 T106.75: öffentliche Tür des graph-Features — nur für Hub-Komposition und Routen. */
import type { FastifyInstance } from "fastify";
import type { GraphApi } from "./application/api.ts";
import type { ProjectPathGuard } from "./application/ports.ts";
import { registerGraphRoutes } from "./presentation/graph.routes.ts";
import type { RouteContext } from "../../route-context.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface GraphPorts {
  isPathAllowed: ProjectPathGuard;
}

export interface GraphFeature {
  api: GraphApi;
  registerRoutes(app: FastifyInstance, ctx: RouteContext): void;
}

export function createGraphFeature(ports: GraphPorts): GraphFeature {
  const api: GraphApi = { isPathAllowed: ports.isPathAllowed };
  return {
    api,
    registerRoutes(app, ctx) {
      registerGraphRoutes(app, ctx, api);
    },
  };
}
