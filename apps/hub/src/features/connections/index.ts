/** EPIC-P106 T106.71: öffentliche Tür des Verbindungs-Features — nur für Hub-Komposition und Routen. */
import type { ConnectionsApi } from "./application/api.ts";
import type { SettingsStore } from "./application/ports.ts";
import { ConnectionStore, probeEndpoint } from "./infrastructure/connections.store.ts";
import { CustomModelStore, writePiProvider } from "./infrastructure/custom-models.store.ts";

export type { ConnectionsApi } from "./application/api.ts";
export { probeEndpoint } from "./infrastructure/connections.store.ts";
export { writePiProvider } from "./infrastructure/custom-models.store.ts";

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface ConnectionsPorts {
  settings: SettingsStore;
}

export function createConnectionsFeature(ports: ConnectionsPorts): ConnectionsApi {
  return {
    registry: new ConnectionStore(ports.settings),
    probe: (baseUrl, fetchImpl) => probeEndpoint(baseUrl, fetchImpl),
    models: new CustomModelStore(ports.settings),
    writePi: (file, input, opts) => writePiProvider(file, input, opts ?? {}),
  };
}
