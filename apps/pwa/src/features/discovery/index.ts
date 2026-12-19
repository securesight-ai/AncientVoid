import type { DiscoveryClient, DiscoveryCopyPort } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { DiscoveryFrame } from "./application/frame.ts";
import { DiscoveryFrameContext } from "./application/frame-context.ts";
import { DiscoveryPane } from "./presentation/DiscoveryPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DiscoveryFeatureDeps {
  api: DiscoveryClient;
  copy: DiscoveryCopyPort;
}

export interface DiscoveryFeature {
  DiscoveryPane: typeof DiscoveryPane;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: DiscoveryFrame;
}

export function createDiscoveryFeature(deps: DiscoveryFeatureDeps): DiscoveryFeature {
  const frame: DiscoveryFrame = {
    api: deps.api,
    copy: deps.copy,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(DiscoveryFrameContext.Provider, { value: frame }, children) as VNode;
  return { DiscoveryPane, Provider, frame };
}
