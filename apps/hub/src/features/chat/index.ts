/**
 * Chat-Fassade WP1 — öffentliche Tür des Features `chat` (D4: genau ein Parameter, alle
 * Felder Pflicht). Das Feature ist bewusst klein: Es hält ein beim Start geprägtes Profil
 * und stellt eine Lese-Route bereit. Sessions, Events, Anhänge, Sprache und Freigaben
 * bleiben bei ihren eigenen Features (ADR-0146, kein Feature importiert ein anderes).
 */
import type { ChatProfileView } from "@ancientvoid/contracts";
import type { ChatFeature } from "./application/api.ts";
import { readStartupMetrics, type StartupLogSource } from "./infrastructure/startup-metrics.ts";
import { createVerdichtungsLaeufe, type VerdichtungsDb, type VerdichtungsQuellen } from "./infrastructure/verdichtungs-laeufe.ts";

export interface ChatFeatureDeps {
  /** Das fertige Profil aus `checkChat` — die Composition prüft, bevor sie hier anruft. */
  profile: ChatProfileView;
  /** Installationsspezifische Logquellen; die Composition reicht sie durch. */
  startupSources: readonly StartupLogSource[];
  /** Zugang zur Tabelle `compaction_runs` (die Migration gehört zum Feature). */
  db: VerdichtungsDb;
  /** Die alten Verläufe zum einmaligen Nachfüllen; leere Liste heißt: nichts nachfüllen. */
  verdichtungsQuellen: VerdichtungsQuellen;
}

export function createChatFeature(deps: ChatFeatureDeps): ChatFeature {
  const profile = deps.profile;
  const startupSources = deps.startupSources;
  const verdichtungen = createVerdichtungsLaeufe(deps.db, deps.verdichtungsQuellen);
  return {
    profile: () => profile,
    startups: () => ({ ...readStartupMetrics(startupSources), configured: startupSources.length }),
    compactions: () => verdichtungen.ansicht(),
  };
}

export { checkChat } from "./domain/profile.ts";
export { registerChatEngineRoutes, registerChatRoutes } from "./presentation/chat.routes.ts";
export { createChatEngines, type ChatEngines } from "./application/engines.ts";
export { systemdHost } from "./infrastructure/systemd.ts";
export { isGitRepo } from "./infrastructure/git-probe.ts";
export type { ChatAdapterInfo, ChatConfig, ChatFeature } from "./application/api.ts";
