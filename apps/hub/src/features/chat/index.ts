/**
 * Chat-Fassade WP1 — öffentliche Tür des Features `chat` (D4: genau ein Parameter, alle
 * Felder Pflicht). Das Feature ist bewusst klein: Es hält ein beim Start geprägtes Profil
 * und stellt eine Lese-Route bereit. Sessions, Events, Anhänge, Sprache und Freigaben
 * bleiben bei ihren eigenen Features (ADR-0146, kein Feature importiert ein anderes).
 */
import type { ChatProfileView } from "@ancientvoid/contracts";
import type { ChatFeature } from "./application/api.ts";
import { readStartupMetrics, type StartupLogSource } from "./infrastructure/startup-metrics.ts";

export interface ChatFeatureDeps {
  /** Das fertige Profil aus `checkChat` — die Composition prüft, bevor sie hier anruft. */
  profile: ChatProfileView;
  /** Installationsspezifische Logquellen; die Composition reicht sie durch. */
  startupSources: readonly StartupLogSource[];
}

export function createChatFeature(deps: ChatFeatureDeps): ChatFeature {
  const profile = deps.profile;
  const startupSources = deps.startupSources;
  return {
    profile: () => profile,
    startups: () => ({ ...readStartupMetrics(startupSources), configured: startupSources.length }),
  };
}

export { checkChat } from "./domain/profile.ts";
export { registerChatRoutes } from "./presentation/chat.routes.ts";
export { isGitRepo } from "./infrastructure/git-probe.ts";
export type { ChatAdapterInfo, ChatConfig, ChatFeature } from "./application/api.ts";
