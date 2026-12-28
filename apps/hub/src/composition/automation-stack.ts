/**
 * Composition: Schwarm, Automationen und Dark-Trigger samt Start/Stopp (aus legacy.ts gelöst, EPIC-P106 T106.67).
 * Eigene Start- und Stopp-Einträge: Der Hub-Boot hängt sie an seine Listen, ohne die Dienste zu kennen.
 */
import { resolve } from "node:path";
import { hostname } from "node:os";
import { toHostId, type ActionDefinition } from "@ancientvoid/contracts";
import type { SessionsApi } from "../features/sessions/application/api.ts";
import type { HubConfig } from "./config.ts";
import { wireSwarm } from "./swarm.ts";
import { wireAutomations } from "./automations.ts";
import { wireDarkTriggers, type wireDarkFactory } from "./dark-factory.ts";
import type { wireLoops } from "./loops.ts";
import type { Startable, Stoppable } from "./lifecycle.ts";

type Log = { info(message: string): void };

export interface AutomationStackInput {
  config: Pick<HubConfig, "hostId" | "projectRoots">;
  dataDir: string;
  sessions: SessionsApi;
  darkFactory: ReturnType<typeof wireDarkFactory>;
  loops: Awaited<ReturnType<typeof wireLoops>>;
  logger: Log;
  /** Konfigurierte und vom Hub gestellte Aktionen — Route und Start sehen dieselben. */
  actions: ActionDefinition[];
}

export async function wireAutomationStack(input: AutomationStackInput) {
  const { config, dataDir, sessions, darkFactory, loops, logger, actions } = input;
  const swarm = wireSwarm({ sessions, dataDir });
  await swarm.ready;
  const automations = wireAutomations({
    swarm,
    darkFactory,
    loops,
    dataDir,
    hostId: config.hostId ?? toHostId(hostname()),
    sessions,
    projectRoots: config.projectRoots.map((root) => resolve(root)),
    log: (line) => logger.info(`automations: ${line}`),
    actions,
  });
  // EPIC-P91 T91.4: „Bug angelegt“ und „Pflicht-Check rot auf main“.
  const darkTriggers = wireDarkTriggers({ dataDir, darkFactory, automations, logger });
  const startup: Startable[] = [
    { name: "automations", start: () => { automations.start(); } },
    { name: "darkTriggers", start: () => { darkTriggers.start(); } },
  ];
  // Registrierungsfolge; stopAll läuft rückwärts: erst die Automationen, dann ihre Auslöser.
  const shutdown: Stoppable[] = [
    { name: "darkTriggers", stop: () => { darkTriggers.stop(); } },
    { name: "automations", stop: () => { automations.stop(); } },
  ];
  return { swarm, automations, darkTriggers, startup, shutdown };
}
