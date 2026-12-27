/**
 * Chat-Fassade WP1 — öffentliche Tür des Features `chat` (D4: genau ein Parameter, alle
 * Felder Pflicht). Das Feature ist bewusst klein: Es hält ein beim Start geprägtes Profil
 * und stellt eine Lese-Route bereit. Sessions, Events, Anhänge, Sprache und Freigaben
 * bleiben bei ihren eigenen Features (ADR-0146, kein Feature importiert ein anderes).
 */
import type { ChatProfileView } from "@ancientvoid/contracts";
import type { ChatFeature } from "./application/api.ts";

export interface ChatFeatureDeps {
  /** Das fertige Profil aus `checkChat` — die Composition prüft, bevor sie hier anruft. */
  profile: ChatProfileView;
}

export function createChatFeature(deps: ChatFeatureDeps): ChatFeature {
  const profile = deps.profile;
  return { profile: () => profile };
}

export { checkChat, capabilitiesOf, pathInsideRoots } from "./domain/profile.ts";
export { registerChatRoutes } from "./presentation/chat.routes.ts";
export { chatConfig } from "./infrastructure/config.ts";
export { isGitRepo } from "./infrastructure/git-probe.ts";
export type { ChatAdapterInfo, ChatCheckInput, ChatConfig, ChatFeature } from "./application/api.ts";
