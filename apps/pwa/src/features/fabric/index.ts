import type { FabricClient } from "./application/ports.ts";
import { FabricPane, setFabricApi } from "./presentation/FabricPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FabricFeatureDeps {
  api: FabricClient;
}

export interface FabricFeature {
  FabricPane: typeof FabricPane;
}

export function createFabricFeature(deps: FabricFeatureDeps): FabricFeature {
  setFabricApi(deps.api);
  return { FabricPane };
}
