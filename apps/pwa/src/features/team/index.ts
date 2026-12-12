import type { TeamClient } from "./application/ports.ts";
import { TeamPairingSettings, setTeamApi } from "./presentation/TeamPairingSettings.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface TeamFeatureDeps {
  api: TeamClient;
}

export interface TeamFeature {
  TeamPairingSettings: typeof TeamPairingSettings;
}

export function createTeamFeature(deps: TeamFeatureDeps): TeamFeature {
  setTeamApi(deps.api);
  return { TeamPairingSettings };
}
