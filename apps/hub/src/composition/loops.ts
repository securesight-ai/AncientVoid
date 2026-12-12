// composition/loops.ts — Verdrahtung des Loops-Features (ADR-0146): das Feature kennt nur seine
// Häfen; Harness-Register, Sessiondienst, Dark-Fabrik und Modulauflöser kommen von außen herein.
import type { SessionSpec } from "@ancientvoid/contracts";
import { resolveAdapterModule } from "./resolve-module.ts";
import type { AdapterRegistry } from "./adapter-registry.ts";
import type { DarkFactory } from "../features/dark-factory/application/factory.ts";
import { createLoopsFeature } from "../features/loops/index.ts";
import { internalLoopStarter } from "../features/loops/application/internal-starter.ts";
import type { LoopRegistry } from "../features/loops/application/registry.ts";
import type { LoopRegistrationInput } from "../features/loops/application/ports.ts";

interface LoopsWiring {
  harness: AdapterRegistry;
  sessions: { create(spec: SessionSpec, actor: string): Promise<{ id: string }> };
  darkFactory: DarkFactory;
  registrations: readonly LoopRegistrationInput[];
  configPath: string;
  stateDir: string;
  log: (msg: string, fields?: Record<string, unknown>) => void;
}

export async function wireLoops(deps: LoopsWiring): Promise<LoopRegistry> {
  const resolveModule = async (module: string, configPath: string): Promise<unknown> => {
    const spec = await resolveAdapterModule(module, configPath);
    return import(spec);
  };
  const feature = createLoopsFeature({ agentsSource: deps.harness, resolveModule, stateDir: deps.stateDir });
  const loops = feature.registry;
  for (const error of await feature.load(deps.registrations, deps.configPath)) deps.log("loop not loaded", { error });
  // EPIC-P19: Jeder geladene Connector wird als interner Adapter `loop:<id>` registriert.
  for (const info of loops.list()) {
    const connector = loops.connector(info.id);
    if (!connector) continue;
    deps.harness.register(
      `loop:${connector.id}`,
      () =>
        feature.adapterFor(connector, {
          // ADR-0113: Review-Sessions des eigenen Connectors — interne Session über den
          // Sessiondienst (sichtbar in der PWA), Actor loop-review, nie in `dark`;
          // loops.start bleibt für HTTP Menschen-only.
          startSession: internalLoopStarter(connector.id, (spec, actor) => deps.sessions.create(spec, actor)),
          // ADR-0129: Not-Aus, Limits und Dedupe entscheidet der Hub.
          dark: (sessionId) => deps.darkFactory.gateFor(sessionId),
        }),
      undefined,
      `loop:${connector.id}`,
    );
  }
  return loops;
}
