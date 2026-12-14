import type { AutomationCachePort, AutomationsApiPort, AutomationsShell } from "./application/ports.ts";
import { resetAutomations, wireAutomations } from "./application/frame.ts";
import { AutomationsPane } from "./presentation/AutomationsPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface AutomationsFeatureDeps {
  api: AutomationsApiPort;
  cache: AutomationCachePort;
  shell: AutomationsShell;
}

export interface AutomationsFeature {
  AutomationsPane: typeof AutomationsPane;
}

export function createAutomationsFeature(deps: AutomationsFeatureDeps): AutomationsFeature {
  resetAutomations();
  wireAutomations({ api: deps.api, cache: deps.cache, shell: deps.shell });
  return { AutomationsPane };
}
