import type { FleetClient } from "./application/ports.ts";
import { resetFleet, wireFleet } from "./application/frame.ts";
import { FleetSettings } from "./presentation/FleetSettings.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FleetFeatureDeps {
  api: FleetClient;
}

export interface FleetFeature {
  FleetSettings: typeof FleetSettings;
}

export function createFleetFeature(deps: FleetFeatureDeps): FleetFeature {
  resetFleet();
  wireFleet({ api: deps.api });
  return { FleetSettings };
}
