import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { AutomationCachePort, AutomationsApiPort, AutomationsShell } from "./application/ports.ts";
import type { AutomationsFrame } from "./application/frame.ts";
import { AutomationsFrameContext } from "./application/frame-context.ts";
import { AutomationsPane } from "./presentation/AutomationsPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface AutomationsFeatureDeps {
  api: AutomationsApiPort;
  cache: AutomationCachePort;
  shell: AutomationsShell;
}

export interface AutomationsFeature {
  AutomationsPane: typeof AutomationsPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: AutomationsFrame;
}

export function createAutomationsFeature(deps: AutomationsFeatureDeps): AutomationsFeature {
  const frame: AutomationsFrame = { api: deps.api, cache: deps.cache, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(AutomationsFrameContext.Provider, { value: frame }, children) as VNode;
  return { AutomationsPane, Provider, frame };
}
