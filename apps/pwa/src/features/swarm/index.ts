import type { SwarmApiPort, SwarmCachePort, SwarmShell } from "./application/ports.ts";
import { resetSwarm, wireSwarm } from "./application/frame.ts";
import { SwarmsPane } from "./presentation/SwarmsPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SwarmFeatureDeps {
  api: SwarmApiPort;
  cache: SwarmCachePort;
  shell: SwarmShell;
}

export interface SwarmFeature {
  SwarmsPane: typeof SwarmsPane;
}

export function createSwarmFeature(deps: SwarmFeatureDeps): SwarmFeature {
  resetSwarm();
  wireSwarm({
    api: deps.api,
    cache: deps.cache,
    shell: deps.shell,
  });
  return { SwarmsPane };
}
