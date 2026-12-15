import type { OverviewClient, OverviewFirstRun, OverviewHashes, OverviewShell } from "./application/ports.ts";
import { bindOverviewRegisterField, resetOverviewFrame, wireOverviewFrame, type OverviewFrame } from "./application/frame.ts";
import { createOverviewPrefs } from "./infrastructure/prefs.ts";
import { Dashboard } from "./presentation/Dashboard.tsx";

export { bindOverviewRegisterField };

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface OverviewFeatureDeps {
  api: OverviewClient;
  hashes: OverviewHashes;
  firstRun: OverviewFirstRun;
  shell: OverviewShell;
  frame: Omit<OverviewFrame, "api" | "hashes" | "firstRun" | "shell" | "prefs">;
}

export interface OverviewFeature {
  Dashboard: typeof Dashboard;
}

export function createOverviewFeature(deps: OverviewFeatureDeps): OverviewFeature {
  resetOverviewFrame();
  wireOverviewFrame({
    ...deps.frame,
    api: deps.api,
    hashes: deps.hashes,
    firstRun: deps.firstRun,
    shell: deps.shell,
    prefs: createOverviewPrefs(),
  });
  return { Dashboard };
}
