import type { DiscoveryClient, DiscoveryCopyPort } from "./application/ports.ts";
import { resetDiscovery, wireDiscovery } from "./application/frame.ts";
import { DiscoveryPane } from "./presentation/DiscoveryPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DiscoveryFeatureDeps {
  api: DiscoveryClient;
  copy: DiscoveryCopyPort;
}

export interface DiscoveryFeature {
  DiscoveryPane: typeof DiscoveryPane;
}

export function createDiscoveryFeature(deps: DiscoveryFeatureDeps): DiscoveryFeature {
  resetDiscovery();
  wireDiscovery({
    api: deps.api,
    copy: deps.copy,
  });
  return { DiscoveryPane };
}
