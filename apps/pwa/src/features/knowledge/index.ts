import type { KnowledgeCache, KnowledgeClient, KnowledgeShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { KnowledgeFrame } from "./application/frame.ts";
import { KnowledgeFrameContext } from "./application/frame-context.ts";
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
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: KnowledgeFrame;
}

export function createKnowledgeFeature(deps: KnowledgeFeatureDeps): KnowledgeFeature {
  const frame: KnowledgeFrame = { api: deps.api, cache: deps.cache, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(KnowledgeFrameContext.Provider, { value: frame }, children) as VNode;
  return { KnowledgePanel, KnowledgeSettings, Provider, frame };
}
