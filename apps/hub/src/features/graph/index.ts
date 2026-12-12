/** EPIC-P106 T106.75 / T106.71-Nachzug: öffentliche Tür des graph-Features — nur für Hub-Komposition und Routen. */
import type { FastifyInstance } from "fastify";
import { buildFileGraph as buildWithIo } from "./application/scan.ts";
import { diagnoseGraph as diagnoseWithIo } from "./application/diagnose.ts";
import type { GraphApi } from "./application/api.ts";
import type { GraphIo, ProjectPathGuard } from "./application/ports.ts";
import { registerGraphRoutes } from "./presentation/graph.routes.ts";
import type { GraphRouteDeps } from "./presentation/graph.routes.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface GraphPorts {
  isPathAllowed: ProjectPathGuard;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeGraphIo()`. */
  io: GraphIo;
}

export interface GraphFeature {
  api: GraphApi;
  registerRoutes(app: FastifyInstance, ctx: GraphRouteDeps): void;
}

export function createGraphFeature(ports: GraphPorts): GraphFeature {
  const api: GraphApi = {
    isPathAllowed: ports.isPathAllowed,
    buildFileGraph: (root, opts) => buildWithIo(root, opts ?? {}, ports.io),
    diagnoseGraph: (root, paths, opts) => diagnoseWithIo(root, paths, opts, ports.io),
    canonicalPath: (path) => ports.io.realpath(path).catch(() => path),
  };
  return {
    api,
    registerRoutes(app, ctx) {
      registerGraphRoutes(app, ctx, api);
    },
  };
}
