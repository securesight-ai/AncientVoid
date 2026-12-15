/** EPIC-P106 T106.71: öffentliche Tür des Verbindungs-Features — nur für Hub-Komposition und Routen. */
import type { FastifyInstance } from "fastify";
import type { ConnectionsApi } from "./application/api.ts";
import type { SettingsStore } from "./application/ports.ts";
import { ConnectionStore, probeEndpoint } from "./infrastructure/connections.store.ts";
import { CustomModelStore, writePiProvider } from "./infrastructure/custom-models.store.ts";
import { githubTokenStatus, writeGithubToken } from "./infrastructure/github-token-file.ts";
import { newShortId } from "./infrastructure/ids.ts";
import { piModelsFile } from "./infrastructure/pi-paths.ts";
import { registerConnectionRoutes } from "./presentation/connections.routes.ts";
import type { ConnectionsRouteDeps } from "./presentation/connections.routes.ts";

export { probeEndpoint } from "./infrastructure/connections.store.ts";
export { writePiProvider } from "./infrastructure/custom-models.store.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface ConnectionsPorts {
  settings: SettingsStore;
}

export interface ConnectionsFeature {
  api: ConnectionsApi;
  registerRoutes(app: FastifyInstance, ctx: ConnectionsRouteDeps): void;
}

export function createConnectionsFeature(ports: ConnectionsPorts): ConnectionsFeature {
  const api: ConnectionsApi = {
    registry: new ConnectionStore(ports.settings),
    probe: (baseUrl, fetchImpl) => probeEndpoint(baseUrl, fetchImpl),
    models: new CustomModelStore(ports.settings),
    writePi: (file, input, opts) => writePiProvider(file, input, opts ?? {}),
    githubTokenStatus,
    writeGithubToken,
    newShortId,
    piModelsFile,
  };
  return {
    api,
    registerRoutes(app, ctx) {
      registerConnectionRoutes(app, ctx, api);
    },
  };
}
