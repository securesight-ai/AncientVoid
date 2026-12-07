import type { LoopConnector, LoopDarkGate, LoopSessionStarter } from "@ancientvoid/contracts";
import { loopAgents, type LoopAgentsSource } from "./domain/agents.ts";
import { LoopRegistry } from "./application/registry.ts";
import { loadLoops } from "./infrastructure/load.ts";
import { loopAsAdapter } from "./infrastructure/loop-adapter.ts";
import type { LoopModuleResolver, LoopRegistrationInput, LoopResumableAdapter } from "./application/ports.ts";

/** Die Häfen des Loops-Features (ADR-0146): alles Große kommt von außen hereingereicht. */
export interface LoopsPorts {
  agentsSource: LoopAgentsSource;
  resolveModule: LoopModuleResolver;
  stateDir: string;
}

export { LoopRegistry } from "./application/registry.ts";
export { loopAgents } from "./domain/agents.ts";
export { loopAsAdapter } from "./infrastructure/loop-adapter.ts";

/** Die öffentliche Tür des Features — dasselbe Register, dasselbe Laden, derselbe Adapter-Shim. */
export interface LoopsFeature {
  registry: LoopRegistry;
  load(registrations: readonly LoopRegistrationInput[], configPath: string): Promise<string[]>;
  adapterFor(connector: LoopConnector, opts: { startSession?: LoopSessionStarter; dark?: (sessionId: string) => LoopDarkGate }): LoopResumableAdapter;
}

/** D4: genau ein Parameter, Deps-Typ in dieser Datei. */
export function createLoopsFeature(ports: LoopsPorts): LoopsFeature {
  const agents = () => loopAgents(ports.agentsSource);
  const registry = new LoopRegistry(agents);
  return {
    registry,
    load: (registrations, configPath) => loadLoops(registry, registrations, configPath, ports.resolveModule),
    adapterFor: (connector, opts) => loopAsAdapter(connector, { ...opts, stateDir: ports.stateDir, agents }),
  };
}
