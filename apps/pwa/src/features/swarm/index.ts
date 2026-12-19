import type { SwarmApiPort, SwarmCachePort, SwarmShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { SwarmFrame } from "./application/frame.ts";
import { SwarmFrameContext } from "./application/frame-context.ts";
import { SwarmsPane } from "./presentation/SwarmsPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SwarmFeatureDeps {
  api: SwarmApiPort;
  cache: SwarmCachePort;
  shell: SwarmShell;
}

export interface SwarmFeature {
  SwarmsPane: typeof SwarmsPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SwarmFrame;
}

export function createSwarmFeature(deps: SwarmFeatureDeps): SwarmFeature {
  const frame: SwarmFrame = {
    api: deps.api,
    cache: deps.cache,
    shell: deps.shell,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SwarmFrameContext.Provider, { value: frame }, children) as VNode;
  return { SwarmsPane, Provider, frame };
}
