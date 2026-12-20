/**
 * EPIC-P106 T106.55: Fabric verdrahten — Store/Service bauen und Routen registrieren.
 * Kein Feld in Route-Deps; HubAppDeps.fabric bleibt für Tests und legacy.ts.
 */
import { resolve } from "node:path";
import { createFabricFeature, type FabricFeature } from "../features/fabric/index.ts";
import { FabricService } from "../features/fabric/application/service.ts";
import { FabricControlFileStore } from "../features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../features/fabric/infrastructure/store.ts";

export type { FabricService };

/** Persistenter Fabric-Dienst unter `<dataDir>/fabric` (K7). */
export function wireFabricService(input: { dataDir: string }): FabricService {
  const root = resolve(input.dataDir, "fabric");
  return new FabricService(new FabricProjectStore(root), { control: new FabricControlFileStore(root) });
}

/** Composition Root: Feature mit Dienst oder ohne (dann 501). */
export function wireFabric(input: { service: FabricService | null }): FabricFeature {
  return createFabricFeature({ service: input.service });
}
