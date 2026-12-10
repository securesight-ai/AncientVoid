/**
 * EPIC-P106 T106.54: Fabric-Store + Service verdrahten.
 * Presentation/RouteDeps-Ablösung folgt in T106.55.
 */
import { resolve } from "node:path";
import { FabricService } from "../features/fabric/application/service.ts";
import { FabricProjectStore } from "../features/fabric/infrastructure/store.ts";

export interface WireFabricInput {
  dataDir: string;
}

export function wireFabric(input: WireFabricInput): FabricService {
  return new FabricService(new FabricProjectStore(resolve(input.dataDir, "fabric")));
}
