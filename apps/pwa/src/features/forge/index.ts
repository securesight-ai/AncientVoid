import type { ForgeApiPort, ForgeShell } from "./application/ports.ts";
import { resetForge, wireForge } from "./application/frame.ts";
import { ForgePanel } from "./presentation/ForgePanel.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ForgeFeatureDeps {
  api: ForgeApiPort;
  shell: ForgeShell;
}

export interface ForgeFeature {
  ForgePanel: typeof ForgePanel;
}

export function createForgeFeature(deps: ForgeFeatureDeps): ForgeFeature {
  resetForge();
  wireForge({
    api: deps.api,
    shell: deps.shell,
  });
  return { ForgePanel };
}
