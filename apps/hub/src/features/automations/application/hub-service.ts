import { resolve as pathResolve } from "node:path";
import { AutomationService } from "./service.ts";
import type { AutomationOutcome } from "@ancientvoid/contracts";
import type { HubAutomationDeps } from "./hub-launcher.ts";
import { createHubLauncher } from "./hub-launcher.ts";
import { createHubPrechecker } from "./hub-prechecker.ts";

const SCRIPT_OUTCOMES_KEEP = 256;

/** Der Launcher der Hub-Instanz — Zustand (Abbruch, Skript-Spiegel) lebt in der Instanz, nie im Modul. */
export function createHubAutomationService(deps: HubAutomationDeps): AutomationService {
  const signal = new AbortController();
  // ADR-0080: Skript-Dispatches haben keine Referenz — das Ergebnis wird gespiegelt, bis der Abgleich es holt.
  // Nach einem Neustart ist der Spiegel leer: ein dispatchter Skript-Claim gilt als unknown (K7), nie geraten.
  const scriptOutcomes = new Map<string, AutomationOutcome>();
  const rememberScriptOutcome = (claimKey: string, outcome: AutomationOutcome): void => {
    scriptOutcomes.set(claimKey, outcome);
    while (scriptOutcomes.size > SCRIPT_OUTCOMES_KEEP) {
      const oldest = scriptOutcomes.keys().next().value;
      if (oldest === undefined) break;
      scriptOutcomes.delete(oldest);
    }
  };
  const launcher = createHubLauncher(deps, signal, scriptOutcomes, rememberScriptOutcome);
  const prechecker = createHubPrechecker(deps, signal);
  return new AutomationService({ root: pathResolve(deps.dataDir, "automations"), hostId: deps.hostId, launcher, prechecker, io: deps.io, ...(deps.log ? { log: deps.log } : {}) });
}
