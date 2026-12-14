import type { KnowledgeCache, KnowledgeClient, KnowledgeShell } from "./application/ports.ts";
import { resetKnowledge, wireKnowledge } from "./application/frame.ts";
import { KnowledgePanel } from "./presentation/KnowledgePanel.tsx";
import { KnowledgeSettings } from "./presentation/KnowledgeSettings.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface KnowledgeFeatureDeps {
  api: KnowledgeClient;
  cache: KnowledgeCache;
  shell: KnowledgeShell;
}

export interface KnowledgeFeature {
  KnowledgePanel: typeof KnowledgePanel;
  KnowledgeSettings: typeof KnowledgeSettings;
}

export function createKnowledgeFeature(deps: KnowledgeFeatureDeps): KnowledgeFeature {
  resetKnowledge();
  wireKnowledge({ api: deps.api, cache: deps.cache, shell: deps.shell });
  return { KnowledgePanel, KnowledgeSettings };
}
