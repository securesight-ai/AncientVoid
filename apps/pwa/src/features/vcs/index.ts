import type { VcsClient, VcsHashes } from "./application/ports.ts";
import { VcsRail, setVcsDeps } from "./presentation/VcsRail.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface VcsFeatureDeps {
  api: VcsClient;
  hashes: VcsHashes;
}

export interface VcsFeature {
  VcsRail: typeof VcsRail;
}

export function createVcsFeature(deps: VcsFeatureDeps): VcsFeature {
  setVcsDeps(deps.api, deps.hashes);
  return { VcsRail };
}
